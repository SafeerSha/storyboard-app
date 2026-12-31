"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";

export type LiveVoiceStatus =
  | "disconnected"
  | "connecting"
  | "listening"
  | "speaking"
  | "error";

export interface LivePendingAction {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  requiresTap?: boolean;
}

export interface LiveActionResolved {
  id: string;
  tool: string;
  status: "confirmed" | "cancelled";
  ok: boolean;
  error?: string;
}

interface UseGeminiLiveVoiceOptions {
  lang: "en-IN" | "en-US" | "ml-IN";
  voiceName?: string;
  projectId: string | null;
  conversationId: string | null;
  muted: boolean;
  onConversationId?: (id: string) => void;
  onUserTranscript?: (text: string, interim: boolean) => void;
  onModelTranscript?: (text: string) => void;
  onPendingAction?: (action: LivePendingAction) => void;
  onActionResolved?: (event: LiveActionResolved) => void;
  onToolCall?: (tool: string, ok: boolean) => void;
  onTurnComplete?: () => void;
  onInterrupted?: () => void;
  onFallback?: (reason: string) => void;
}

const TARGET_INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;
const CHUNK_TARGET_SAMPLES = 1600; // 100ms at 16 kHz

function resolveVoiceLiveUrl(): string {
  const configured = (process.env.NEXT_PUBLIC_SOCKET_URL || "").trim();
  const base = configured
    ? configured.replace(/\/+$/, "")
    : typeof window !== "undefined"
      ? window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1"
        ? `${window.location.protocol}//${window.location.hostname}:4000`
        : window.location.origin
      : "http://localhost:4000";
  return `${base}/voice-live`;
}

function downsampleToInt16(
  input: Float32Array,
  inputRate: number,
  targetRate: number,
): Int16Array {
  if (inputRate === targetRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  const ratio = inputRate / targetRate;
  const outLength = Math.floor(input.length / ratio);
  const out = new Int16Array(outLength);
  let offset = 0;
  for (let i = 0; i < outLength; i++) {
    const nextOffset = Math.min(input.length, Math.round((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = offset; j < nextOffset; j++) {
      sum += input[j];
      count++;
    }
    const sample = count > 0 ? sum / count : 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offset = nextOffset;
  }
  return out;
}

function int16ToBase64(samples: Int16Array): string {
  const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

function base64ToFloat32(b64: string): Float32Array {
  const binary = window.atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
  const out = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    out[i] = int16[i] / 0x8000;
  }
  return out;
}

export function useGeminiLiveVoice(options: UseGeminiLiveVoiceOptions) {
  const [status, setStatus] = useState<LiveVoiceStatus>("disconnected");
  const [micLevel, setMicLevel] = useState(0);
  const [errorNote, setErrorNote] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextPlayTimeRef = useRef(0);
  const pcmBufferRef = useRef<number[]>([]);
  const activeRef = useRef(false);
  const readyRef = useRef(false);
  const connectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mutedRef = useRef(options.muted);
  mutedRef.current = options.muted;

  const optsRef = useRef(options);
  optsRef.current = options;

  const flushPlaybackQueue = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Already stopped
      }
    }
    activeSourcesRef.current.clear();
    nextPlayTimeRef.current = 0;
  }, []);

  const stop = useCallback(() => {
    activeRef.current = false;
    readyRef.current = false;
    if (connectTimerRef.current) {
      clearTimeout(connectTimerRef.current);
      connectTimerRef.current = null;
    }
    flushPlaybackQueue();
    pcmBufferRef.current = [];

    if (processorRef.current) {
      try {
        processorRef.current.onaudioprocess = null;
        processorRef.current.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      processorRef.current = null;
    }

    if (inputCtxRef.current) {
      try {
        void inputCtxRef.current.close();
      } catch {
        // Ignore close errors
      }
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      try {
        void outputCtxRef.current.close();
      } catch {
        // Ignore close errors
      }
      outputCtxRef.current = null;
    }

    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }

    if (socketRef.current) {
      try {
        socketRef.current.emit("voice:stop", {});
        socketRef.current.disconnect();
      } catch {
        // Ignore socket teardown errors
      }
      socketRef.current = null;
    }

    setMicLevel(0);
    setStatus("disconnected");
  }, [flushPlaybackQueue]);

  // Immediately silence playback when user hits Mute
  useEffect(() => {
    if (options.muted) {
      flushPlaybackQueue();
      setStatus((prev) => (prev === "speaking" ? "listening" : prev));
    }
  }, [flushPlaybackQueue, options.muted]);

  const enqueueAudio = useCallback(
    (base64Pcm: string, mimeType?: string) => {
      if (mutedRef.current || !activeRef.current) return;
      try {
        let outCtx = outputCtxRef.current;
        if (!outCtx || outCtx.state === "closed") {
          outCtx = new AudioContext({ sampleRate: OUTPUT_SAMPLE_RATE });
          outputCtxRef.current = outCtx;
        }
        if (outCtx.state === "suspended") {
          void outCtx.resume();
        }

        const rateMatch = mimeType?.match(/rate=(\d+)/i);
        const sampleRate = rateMatch ? Number(rateMatch[1]) : OUTPUT_SAMPLE_RATE;
        const floatSamples = base64ToFloat32(base64Pcm);
        if (floatSamples.length === 0) return;

        const buffer = outCtx.createBuffer(1, floatSamples.length, sampleRate);
        buffer.getChannelData(0).set(floatSamples);

        const source = outCtx.createBufferSource();
        source.buffer = buffer;
        source.connect(outCtx.destination);

        const now = outCtx.currentTime;
        // Use a ~100ms lead-in buffer when starting a burst so network jitter never causes clicks or stutter
        const startAt =
          nextPlayTimeRef.current > now + 0.005
            ? nextPlayTimeRef.current
            : now + 0.1;
        nextPlayTimeRef.current = startAt + buffer.duration;

        activeSourcesRef.current.add(source);
        setStatus("speaking");

        source.onended = () => {
          activeSourcesRef.current.delete(source);
          if (activeSourcesRef.current.size === 0 && activeRef.current) {
            setStatus("listening");
          }
        };

        source.start(startAt);
      } catch {
        // Ignore malformed audio chunk
      }
    },
    [],
  );

  const start = useCallback(async () => {
    stop();
    activeRef.current = true;
    setErrorNote(null);
    setStatus("connecting");

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof AudioContext === "undefined"
    ) {
      activeRef.current = false;
      setStatus("error");
      optsRef.current.onFallback?.("Audio streaming isn't available in this browser.");
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
    } catch (err) {
      activeRef.current = false;
      const errName = err instanceof Error ? err.name : "";
      const note =
        errName === "NotAllowedError" || errName === "PermissionDeniedError"
          ? "Microphone access is blocked. Allow Microphone in your browser bar."
          : errName === "NotFoundError" || errName === "DevicesNotFoundError"
            ? "No microphone was found on this device."
            : "Could not access microphone.";
      setErrorNote(note);
      setStatus("error");
      return;
    }

    if (!activeRef.current) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }
    micStreamRef.current = stream;

    // Fetch a short-lived (2m) auth token via same-origin /api proxy so cross-subdomain
    // WebSocket upgrades (e.g. reqly.xmiravo.com -> reqly-api.xmiravo.com) authenticate cleanly.
    let authToken: string | undefined;
    try {
      const tokenRes = await fetch("/api/bot/voice-token", {
        headers: { "x-skip-loader": "1" },
      });
      if (tokenRes.ok) {
        const data = (await tokenRes.json()) as { token?: string };
        if (typeof data?.token === "string" && data.token) {
          authToken = data.token;
        }
      }
    } catch {
      // Fall back to cookie-based auth (works when frontend and backend share an origin)
    }

    if (!activeRef.current) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }

    const socket = io(resolveVoiceLiveUrl(), {
      withCredentials: true,
      ...(authToken ? { auth: { token: authToken } } : {}),
      transports: ["websocket"],
      reconnection: false,
      timeout: 10000,
    });
    socketRef.current = socket;

    const beginMicCapture = () => {
      if (!activeRef.current || !micStreamRef.current) return;
      try {
        const inputCtx = new AudioContext();
        inputCtxRef.current = inputCtx;
        if (inputCtx.state === "suspended") {
          void inputCtx.resume();
        }
        const source = inputCtx.createMediaStreamSource(micStreamRef.current);
        const processor = inputCtx.createScriptProcessor(2048, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (ev) => {
          if (!activeRef.current || !socketRef.current?.connected) return;
          const raw = ev.inputBuffer.getChannelData(0);

          // Live RMS level for firefly visualization
          let sumSq = 0;
          for (let i = 0; i < raw.length; i++) sumSq += raw[i] * raw[i];
          const rms = Math.sqrt(sumSq / raw.length);
          setMicLevel(Math.min(1, rms * 5.5));

          const down = downsampleToInt16(raw, inputCtx.sampleRate, TARGET_INPUT_SAMPLE_RATE);
          for (let i = 0; i < down.length; i++) pcmBufferRef.current.push(down[i]);

          while (pcmBufferRef.current.length >= CHUNK_TARGET_SAMPLES) {
            const slice = pcmBufferRef.current.splice(0, CHUNK_TARGET_SAMPLES);
            const pcm = new Int16Array(slice);
            socketRef.current.emit("voice:audio", {
              data: int16ToBase64(pcm),
            });
          }
        };

        source.connect(processor);
        // Connect through a silent gain node so onaudioprocess fires without echo
        const silent = inputCtx.createGain();
        silent.gain.value = 0;
        processor.connect(silent);
        silent.connect(inputCtx.destination);
      } catch {
        setErrorNote("Could not initialize live microphone stream.");
        stop();
        optsRef.current.onFallback?.("Live mic init failed.");
      }
    };

    socket.on("connect", () => {
      if (!activeRef.current) {
        socket.disconnect();
        return;
      }
      socket.emit("voice:start", {
        lang: optsRef.current.lang,
        ...(optsRef.current.voiceName ? { voiceName: optsRef.current.voiceName } : {}),
        ...(optsRef.current.projectId ? { projectId: optsRef.current.projectId } : {}),
        ...(optsRef.current.conversationId
          ? { conversationId: optsRef.current.conversationId }
          : {}),
      });
    });

    connectTimerRef.current = setTimeout(() => {
      if (activeRef.current && !readyRef.current) {
        stop();
        optsRef.current.onFallback?.("Live voice timed out connecting — using classic voice.");
      }
    }, 8000);

    socket.on("voice:ready", (payload?: { conversationId?: string | null }) => {
      if (!activeRef.current) return;
      readyRef.current = true;
      if (connectTimerRef.current) {
        clearTimeout(connectTimerRef.current);
        connectTimerRef.current = null;
      }
      if (typeof payload?.conversationId === "string" && payload.conversationId) {
        optsRef.current.onConversationId?.(payload.conversationId);
      }
      setStatus("listening");
      beginMicCapture();
    });

    socket.on("voice:conversation", (payload?: { conversationId?: string }) => {
      if (typeof payload?.conversationId === "string" && payload.conversationId) {
        optsRef.current.onConversationId?.(payload.conversationId);
      }
    });

    socket.on("voice:audio", (payload: { data?: string; mimeType?: string }) => {
      if (payload?.data) enqueueAudio(payload.data, payload.mimeType);
    });

    socket.on(
      "voice:transcript",
      (payload: { role?: string; text?: string; interim?: boolean }) => {
        if (!payload?.text) return;
        if (payload.role === "user") {
          optsRef.current.onUserTranscript?.(payload.text, Boolean(payload.interim));
        } else if (payload.role === "model") {
          optsRef.current.onModelTranscript?.(payload.text);
        }
      },
    );

    socket.on("voice:interrupted", () => {
      // Instant barge-in: cut off every queued audio buffer immediately
      flushPlaybackQueue();
      if (activeRef.current) {
        setStatus("listening");
      }
      optsRef.current.onInterrupted?.();
    });

    socket.on("voice:turn_complete", () => {
      optsRef.current.onTurnComplete?.();
    });

    socket.on("voice:tool_call", (payload: { tool?: string; ok?: boolean }) => {
      if (payload?.tool) optsRef.current.onToolCall?.(payload.tool, Boolean(payload.ok));
    });

    socket.on("voice:pending_action", (payload: LivePendingAction) => {
      if (payload?.id && payload?.tool) optsRef.current.onPendingAction?.(payload);
    });

    socket.on("voice:action_resolved", (payload: LiveActionResolved) => {
      if (payload?.id) optsRef.current.onActionResolved?.(payload);
    });

    socket.on("voice:error", (payload: { message?: string; fallback?: boolean }) => {
      const msg = payload?.message || "Live voice encountered an error.";
      setErrorNote(msg);
      if (payload?.fallback) {
        stop();
        optsRef.current.onFallback?.(msg);
      } else {
        setStatus("error");
      }
    });

    socket.on("voice:closed", (payload?: { reason?: string }) => {
      if (activeRef.current) {
        stop();
        if (payload?.reason === "idle_timeout") {
          setErrorNote("Paused after 2 min of inactivity — tap mic to continue.");
        } else if (payload?.reason === "timeout") {
          setErrorNote("Session reached the 10-min limit — tap mic to continue.");
        }
      }
    });

    socket.on("connect_error", () => {
      if (activeRef.current) {
        stop();
        optsRef.current.onFallback?.("Live voice server unavailable — using classic voice.");
      }
    });

    socket.on("disconnect", (reason) => {
      if (activeRef.current && reason !== "io client disconnect") {
        const wasReady = readyRef.current;
        stop();
        if (!wasReady) {
          optsRef.current.onFallback?.(
            "Live voice disconnected during setup — sign in or try again.",
          );
        }
      }
    });
  }, [enqueueAudio, flushPlaybackQueue, stop]);

  const sendText = useCallback((text: string) => {
    if (!socketRef.current?.connected) return false;
    socketRef.current.emit("voice:text", { text });
    return true;
  }, []);

  const confirmAction = useCallback(async (id: string): Promise<boolean> => {
    const socket = socketRef.current;
    if (!socket?.connected) return false;
    return new Promise((resolve) => {
      socket.emit("voice:confirm_action", { id }, (res?: { ok?: boolean }) => {
        resolve(Boolean(res?.ok));
      });
    });
  }, []);

  const dismissAction = useCallback((id: string) => {
    socketRef.current?.emit("voice:dismiss_action", { id });
  }, []);

  useEffect(() => {
    return () => {
      stop();
    };
  }, [stop]);

  return {
    status,
    micLevel,
    errorNote,
    start,
    stop,
    interrupt: flushPlaybackQueue,
    sendText,
    confirmAction,
    dismissAction,
  };
}
