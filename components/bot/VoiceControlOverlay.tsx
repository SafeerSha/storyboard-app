"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  MessageSquare,
  Mic,
  MicOff,
  ShieldAlert,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";
import {
  expectsUserReply,
  isAllowedVoiceRoute,
  matchLocalVoiceCommand,
  toSpokenSummary,
} from "./voiceCommands";
import {
  useGeminiLiveVoice,
  type LivePendingAction,
} from "./useGeminiLiveVoice";
import type { AgentPendingAction, CopilotMessage } from "./WorkspaceCopilot";

type VoicePhase = "idle" | "listening" | "transcribing" | "thinking" | "speaking" | "error";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

interface SpeechWindow extends Window {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
}

interface VoiceControlOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  onSwitchToChat: () => void;
  onNewChat: () => void;
  onOpenHistory: () => void;
  conversationId: string | null;
  setConversationId: (id: string | null) => void;
  activeProjectId: string | null;
  onAppendExchange: (userMsg: CopilotMessage, assistantMsg: CopilotMessage) => void;
  onConfirmAction: (msg: CopilotMessage) => Promise<void> | void;
  onDismissAction: (msgId: string) => void;
  onRefreshHistory: () => void;
}

const ACTION_LABELS: Record<string, string> = {
  create_project: "Create project",
  add_project_member: "Add project member",
  remove_project_member: "Remove project member",
  delete_project: "Delete project",
  create_epic: "Create module",
  create_story: "Create story",
  update_story: "Update story",
  add_acceptance_criteria: "Add acceptance criteria",
};

const LANG_KEY = "reqly-voice-lang";
const MUTE_KEY = "reqly-voice-muted";
const ENGINE_KEY = "reqly-voice-engine";
const MODE_KEY = "reqly-voice-mode";
const VOICE_KEY = "reqly-voice-name";
const LIVE_VOICES = [
  "Aoede",
  "Kore",
  "Zephyr",
  "Leda",
  "Puck",
  "Charon",
  "Fenrir",
  "Orus",
] as const;

function pickAudioMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
    "audio/ogg",
  ];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
}

export function VoiceControlOverlay({
  isOpen,
  onClose,
  onSwitchToChat,
  onNewChat,
  onOpenHistory,
  conversationId,
  setConversationId,
  activeProjectId,
  onAppendExchange,
  onConfirmAction,
  onDismissAction,
  onRefreshHistory,
}: VoiceControlOverlayProps) {
  const router = useRouter();
  const { setTheme } = useTheme();

  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [supported, setSupported] = useState(true);
  const [muted, setMuted] = useState(false);
  const [lang, setLang] = useState<"en-IN" | "en-US" | "ml-IN">("en-IN");
  const [transcript, setTranscript] = useState("");
  const [lastCommand, setLastCommand] = useState("");
  const [lastReply, setLastReply] = useState<CopilotMessage | null>(null);
  const [spokenText, setSpokenText] = useState("");
  const [revealedChars, setRevealedChars] = useState(0);
  const [sourceCount, setSourceCount] = useState(0);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [activeEngine, setActiveEngine] = useState<"speech" | "recorder">("speech");
  const [micLevel, setMicLevel] = useState(0);
  const [voiceMode, setVoiceMode] = useState<"live" | "classic">("live");
  const [voiceName, setVoiceName] = useState<string>("Aoede");
  const [liveUserText, setLiveUserText] = useState("");
  const [liveModelText, setLiveModelText] = useState("");
  const [liveRevealedChars, setLiveRevealedChars] = useState(0);
  const [livePendingActions, setLivePendingActions] = useState<LivePendingAction[]>([]);
  const liveTurnResetRef = useRef(false);
  const liveRevealFloatRef = useRef(0);
  const liveUserFinalRef = useRef("");
  const liveCaptionSeenRef = useRef(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const discardRecordingRef = useRef(false);
  const maxRecordTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const finalBufferRef = useRef("");
  const sentForSessionRef = useRef(false);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speakFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wordPaceTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const smoothRevealRafRef = useRef<number | null>(null);
  const targetCharsRef = useRef(0);
  const displayCharsRef = useRef(0);
  const boundarySeenRef = useRef(false);
  const submitRef = useRef<(text: string) => void>(() => {});
  const startListeningRef = useRef<() => void>(() => {});
  const rearmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const manualAudioStopRef = useRef(false);
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;

  // Load saved language, mute, and preferred voice engine on mount
  useEffect(() => {
    try {
      const savedLang = window.localStorage.getItem(LANG_KEY);
      if (savedLang === "en-IN" || savedLang === "en-US" || savedLang === "ml-IN") {
        setLang(savedLang);
      }
      setMuted(window.localStorage.getItem(MUTE_KEY) === "1");
      if (window.localStorage.getItem(ENGINE_KEY) === "recorder") {
        setActiveEngine("recorder");
      }
      if (window.localStorage.getItem(MODE_KEY) === "classic") {
        setVoiceMode("classic");
      }
      const savedVoice = window.localStorage.getItem(VOICE_KEY);
      if (savedVoice && (LIVE_VOICES as readonly string[]).includes(savedVoice)) {
        setVoiceName(savedVoice);
      }
    } catch {
      // Ignore storage access errors
    }
    const win = window as SpeechWindow;
    const hasSpeech = Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
    const hasRecorder =
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== "undefined";
    setSupported(hasSpeech || hasRecorder);
    if (!hasSpeech && hasRecorder) {
      setActiveEngine("recorder");
    }
  }, []);

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const clearSpeakTimers = useCallback(() => {
    if (rearmTimerRef.current) {
      clearTimeout(rearmTimerRef.current);
      rearmTimerRef.current = null;
    }
    if (speakFallbackTimerRef.current) {
      clearTimeout(speakFallbackTimerRef.current);
      speakFallbackTimerRef.current = null;
    }
    if (wordPaceTimerRef.current) {
      clearInterval(wordPaceTimerRef.current);
      wordPaceTimerRef.current = null;
    }
    if (smoothRevealRafRef.current !== null) {
      cancelAnimationFrame(smoothRevealRafRef.current);
      smoothRevealRafRef.current = null;
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    clearSpeakTimers();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore synthesis cancel errors
      }
    }
  }, [clearSpeakTimers]);

  const releaseRecorderResources = useCallback(() => {
    if (maxRecordTimerRef.current) {
      clearTimeout(maxRecordTimerRef.current);
      maxRecordTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        void audioCtxRef.current.close();
      } catch {
        // Ignore close errors
      }
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const stopListening = useCallback(
    (discard = true) => {
      clearSilenceTimer();
      if (recognitionRef.current) {
        const rec = recognitionRef.current;
        recognitionRef.current = null;
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        try {
          rec.abort();
        } catch {
          // Ignore abort errors
        }
      }
      if (mediaRecorderRef.current) {
        discardRecordingRef.current = discard;
        const mr = mediaRecorderRef.current;
        if (mr.state !== "inactive") {
          try {
            mr.stop();
          } catch {
            // Ignore stop errors
          }
        }
        if (discard) {
          mediaRecorderRef.current = null;
          chunksRef.current = [];
          releaseRecorderResources();
        }
      } else {
        releaseRecorderResources();
      }
    },
    [clearSilenceTimer, releaseRecorderResources],
  );

  const speak = useCallback(
    (
      text: string,
      options?: {
        onStartReveal?: (summary: string) => void;
        afterSpeak?: () => void;
      },
    ) => {
      const summary = toSpokenSummary(text);
      const onStartReveal = options?.onStartReveal;
      const afterSpeak = options?.afterSpeak;

      // When muted or TTS unavailable, reveal text immediately with no wait
      if (muted || typeof window === "undefined" || !("speechSynthesis" in window)) {
        onStartReveal?.(summary);
        setRevealedChars(summary.length);
        setPhase("idle");
        afterSpeak?.();
        return;
      }

      stopSpeaking();
      boundarySeenRef.current = false;
      let started = false;

      const utterance = new SpeechSynthesisUtterance(summary);
      utterance.lang = lang;
      utterance.rate = lang === "ml-IN" ? 0.96 : 1.03;
      utterance.pitch = 1.0;

      // Pick the best matching installed voice for the selected language
      try {
        const voices = window.speechSynthesis.getVoices();
        const langPrefix = lang.slice(0, 2).toLowerCase();
        const exactVoice = voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase());
        const prefixVoice = voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));
        const picked = exactVoice || prefixVoice;
        if (picked) {
          utterance.voice = picked;
        } else if (lang === "ml-IN") {
          setStatusNote("No Malayalam voice is installed in this browser — showing text reply.");
        }
      } catch {
        // Use browser default voice
      }

      const startWordReveal = () => {
        if (started || !isOpenRef.current) return;
        started = true;
        clearSpeakTimers();
        setPhase("speaking");
        targetCharsRef.current = 0;
        displayCharsRef.current = 0;
        setRevealedChars(0);
        onStartReveal?.(summary);

        // 60fps interpolated glide so bursty browser onboundary events still look silk-smooth
        let lastFrame = performance.now();
        const glide = (now: number) => {
          if (!isOpenRef.current) return;
          const dt = Math.min(64, Math.max(8, now - lastFrame));
          lastFrame = now;
          const target = targetCharsRef.current;
          const current = displayCharsRef.current;
          if (current < target) {
            // Smooth proportional catch-up (~18-48 chars/sec scaled by gap)
            const speed = Math.max(22, (target - current) * 6.5);
            const next = Math.min(target, current + (speed * dt) / 1000);
            displayCharsRef.current = next;
            const rounded = Math.ceil(next);
            setRevealedChars((prev) => (rounded > prev ? rounded : prev));
          }
          smoothRevealRafRef.current = requestAnimationFrame(glide);
        };
        smoothRevealRafRef.current = requestAnimationFrame(glide);

        // Fallback word pacer if this browser voice doesn't emit onboundary events
        let cursor = 0;
        wordPaceTimerRef.current = setInterval(() => {
          if (boundarySeenRef.current || !isOpenRef.current) {
            if (wordPaceTimerRef.current) {
              clearInterval(wordPaceTimerRef.current);
              wordPaceTimerRef.current = null;
            }
            return;
          }
          const nextSpace = summary.indexOf(" ", cursor + 1);
          cursor = nextSpace === -1 ? summary.length : nextSpace + 1;
          targetCharsRef.current = Math.max(targetCharsRef.current, cursor);
          if (cursor >= summary.length && wordPaceTimerRef.current) {
            clearInterval(wordPaceTimerRef.current);
            wordPaceTimerRef.current = null;
          }
        }, 290);
      };

      utterance.onstart = startWordReveal;

      utterance.onboundary = (ev) => {
        if (!isOpenRef.current) return;
        if (!started) startWordReveal();
        if (ev.name && ev.name !== "word") return;
        boundarySeenRef.current = true;
        if (wordPaceTimerRef.current) {
          clearInterval(wordPaceTimerRef.current);
          wordPaceTimerRef.current = null;
        }
        const idx = typeof ev.charIndex === "number" ? ev.charIndex : 0;
        const nextSpace = summary.indexOf(" ", idx);
        const end = nextSpace === -1 ? summary.length : nextSpace + 1;
        targetCharsRef.current = Math.max(
          targetCharsRef.current,
          Math.min(summary.length, end),
        );
      };

      utterance.onend = () => {
        clearSpeakTimers();
        if (isOpenRef.current) {
          setRevealedChars(summary.length);
          setPhase("idle");
          afterSpeak?.();
        }
      };

      utterance.onerror = () => {
        clearSpeakTimers();
        if (isOpenRef.current) {
          if (!started) onStartReveal?.(summary);
          setRevealedChars(summary.length);
          setPhase("idle");
          afterSpeak?.();
        }
      };

      try {
        window.speechSynthesis.speak(utterance);
        // Safety net if a browser fails to emit onstart quickly
        speakFallbackTimerRef.current = setTimeout(() => {
          if (!started && isOpenRef.current) {
            startWordReveal();
          }
        }, 750);
      } catch {
        onStartReveal?.(summary);
        setRevealedChars(summary.length);
        setPhase("idle");
        afterSpeak?.();
      }
    },
    [clearSpeakTimers, lang, muted, stopSpeaking],
  );

  const handleCommandSubmit = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text) {
        setPhase("idle");
        return;
      }

      stopListening(true);
      stopSpeaking();
      setTranscript("");
      setLastCommand(text);
      setStatusNote(null);

      // 1. Instant allowlisted UI / navigation command (zero latency)
      const local = matchLocalVoiceCommand(text);
      if (local) {
        if (local.type === "navigate" && isAllowedVoiceRoute(local.path)) {
          router.push(local.path);
          setStatusNote(`Navigated to ${local.label}`);
          setLastReply(null);
          setSourceCount(0);
          speak(local.spoken);
          return;
        }
        if (local.type === "theme") {
          setTheme(local.theme);
          setStatusNote(local.label);
          setLastReply(null);
          setSourceCount(0);
          speak(local.spoken);
          return;
        }
        if (local.type === "copilot") {
          if (local.action === "close") {
            stopSpeaking();
            onClose();
            return;
          }
          if (local.action === "open_chat") {
            stopSpeaking();
            onSwitchToChat();
            return;
          }
          if (local.action === "new_chat") {
            onNewChat();
            setLastReply(null);
            setStatusNote("Started a fresh conversation");
            speak(local.spoken);
            return;
          }
          if (local.action === "open_history") {
            stopSpeaking();
            onOpenHistory();
            return;
          }
        }
      }

      // 2. Full RAG + tool-calling Copilot request
      setPhase("thinking");
      const nowTime = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });

      const userMsg: CopilotMessage = {
        id: `usr-v-${Date.now()}`,
        role: "user",
        content: text,
        timestamp: nowTime,
      };

      try {
        const res = await fetch("/api/bot/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-skip-loader": "1",
          },
          body: JSON.stringify({
            message: text,
            lang,
            ...(conversationId ? { conversationId } : {}),
            ...(activeProjectId ? { projectId: activeProjectId } : {}),
          }),
        });

        const rawBody = await res.text();
        let data: Record<string, unknown> | null = null;
        try {
          data = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : null;
        } catch {
          data = null;
        }

        if (!res.ok || !data) {
          const msg =
            (typeof data?.error === "string" && data.error) ||
            (typeof data?.message === "string" && data.message) ||
            "Sorry, I couldn't reach the assistant right now. Please try again.";
          setPhase("error");
          setStatusNote(msg);
          speak("Sorry, I ran into an issue reaching your workspace.");
          return;
        }

        if (typeof data.conversationId === "string" && data.conversationId) {
          setConversationId(data.conversationId);
          onRefreshHistory();
        }

        const sources = Array.isArray(data.sources) ? data.sources : [];
        const toolCalls = Array.isArray(data.toolCalls) ? data.toolCalls : [];
        const pendingActions = Array.isArray(data.pendingActions)
          ? (data.pendingActions as AgentPendingAction[])
          : [];
        const replyText =
          (typeof data.reply === "string" && data.reply) ||
          (typeof data.content === "string" && data.content) ||
          "Done.";

        const assistantMsg: CopilotMessage = {
          id: `bot-v-${Date.now()}`,
          role: "assistant",
          content: replyText,
          sources: sources as CopilotMessage["sources"],
          toolCalls: toolCalls as CopilotMessage["toolCalls"],
          pendingActions,
          originalPrompt: text,
          timestamp: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        };

        setSourceCount(sources.length);
        onAppendExchange(userMsg, assistantMsg);

        if (pendingActions.length > 0) {
          const confirmLine =
            "I'm ready to make that change. Please tap Confirm on screen to go ahead.";
          setStatusNote("Confirmation needed on screen before making changes.");
          speak(confirmLine, {
            onStartReveal: (summary) => {
              setSpokenText(summary);
              setLastReply(assistantMsg);
            },
          });
        } else {
          manualAudioStopRef.current = false;
          const shouldListenAfter = !muted && expectsUserReply(toSpokenSummary(replyText));
          // Hold card until speech actually starts so text & audio appear in sync
          speak(replyText, {
            onStartReveal: (summary) => {
              setSpokenText(summary);
              setLastReply(assistantMsg);
            },
            afterSpeak: shouldListenAfter
              ? () => {
                  if (manualAudioStopRef.current || !isOpenRef.current) return;
                  rearmTimerRef.current = setTimeout(() => {
                    if (!manualAudioStopRef.current && isOpenRef.current) {
                      startListeningRef.current();
                    }
                  }, 400);
                }
              : undefined,
          });
        }
      } catch {
        setPhase("error");
        setStatusNote("Connection interrupted. Please try again.");
        speak("Sorry, the connection was interrupted.");
      }
    },
    [
      activeProjectId,
      conversationId,
      lang,
      muted,
      onAppendExchange,
      onClose,
      onNewChat,
      onOpenHistory,
      onRefreshHistory,
      onSwitchToChat,
      router,
      setConversationId,
      setTheme,
      speak,
      stopListening,
      stopSpeaking,
    ],
  );

  submitRef.current = (text: string) => {
    void handleCommandSubmit(text);
  };

  // Universal fallback recorder (works in Brave, Firefox, Safari, Chrome, Edge!)
  const startRecorderListening = useCallback(async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setSupported(false);
      setPhase("error");
      setStatusNote(
        "Microphone recording isn't available in this browser. Type a command below.",
      );
      return;
    }

    stopSpeaking();
    stopListening(true);
    setTranscript("");
    setStatusNote(null);
    discardRecordingRef.current = false;
    chunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!isOpenRef.current) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }

      mediaStreamRef.current = stream;
      const mimeType = pickAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const shouldDiscard = discardRecordingRef.current;
        const recordedMime = (recorder.mimeType || mimeType || "audio/webm").split(";")[0];
        const blob = new Blob(chunksRef.current, { type: recordedMime });
        chunksRef.current = [];
        mediaRecorderRef.current = null;
        releaseRecorderResources();

        if (shouldDiscard || !isOpenRef.current) return;
        if (blob.size < 800) {
          setPhase("idle");
          setStatusNote("Didn't catch any audio — tap mic and speak.");
          return;
        }

        setPhase("transcribing");
        try {
          const ext = recordedMime.includes("mp4")
            ? "m4a"
            : recordedMime.includes("ogg")
              ? "ogg"
              : "webm";
          const form = new FormData();
          form.append("audio", blob, `voice.${ext}`);
          form.append("lang", lang);

          const res = await fetch("/api/bot/transcribe", {
            method: "POST",
            headers: { "x-skip-loader": "1" },
            body: form,
          });
          const raw = await res.text();
          let data: Record<string, unknown> | null = null;
          try {
            data = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
          } catch {
            data = null;
          }

          if (!res.ok || !data) {
            const msg =
              (typeof data?.message === "string" && data.message) ||
              (typeof data?.error === "string" && data.error) ||
              "Could not transcribe audio. Please try again.";
            setPhase("error");
            setStatusNote(msg);
            return;
          }

          const spokenText = typeof data.text === "string" ? data.text.trim() : "";
          if (!spokenText) {
            setPhase("idle");
            setStatusNote("Didn't catch any speech — tap mic and try again.");
            return;
          }
          submitRef.current(spokenText);
        } catch {
          setPhase("error");
          setStatusNote("Could not reach transcription service. Please try again.");
        }
      };

      // Live volume monitor for smooth bars + automatic silence stop
      try {
        const ctx = new AudioContext();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const bins = new Uint8Array(analyser.frequencyBinCount);
        let heardSpeech = false;
        let lastLoudAt = Date.now();
        const startedAt = Date.now();

        const tick = () => {
          if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== "recording") {
            return;
          }
          analyser.getByteFrequencyData(bins);
          let sum = 0;
          for (let i = 0; i < bins.length; i++) sum += bins[i];
          const avg = sum / bins.length;
          setMicLevel(Math.min(1, avg / 55));

          const now = Date.now();
          if (avg > 12) {
            heardSpeech = true;
            lastLoudAt = now;
          } else if (heardSpeech && now - lastLoudAt > 1600) {
            stopListening(false);
            return;
          } else if (!heardSpeech && now - startedAt > 7000) {
            discardRecordingRef.current = true;
            stopListening(true);
            setPhase("idle");
            setStatusNote("Didn't hear anything — tap mic and speak.");
            return;
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        // AudioContext optional; user can tap mic/Space to finish recording
      }

      recorder.start();
      setActiveEngine("recorder");
      setPhase("listening");

      // Hard safety cap of 14 seconds per clip
      maxRecordTimerRef.current = setTimeout(() => {
        if (mediaRecorderRef.current?.state === "recording") {
          stopListening(false);
        }
      }, 14000);
    } catch (err) {
      releaseRecorderResources();
      const errName = err instanceof Error ? err.name : "";
      setPhase("error");
      if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
        setStatusNote(
          "Microphone access is blocked. Click the lock/tune icon in your address bar and allow Microphone.",
        );
      } else if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
        setStatusNote("No microphone was found on this device.");
      } else {
        setStatusNote("Could not access microphone. Please check your device settings.");
      }
    }
  }, [lang, releaseRecorderResources, stopListening, stopSpeaking]);

  const startListening = useCallback(() => {
    const win = window as SpeechWindow;
    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;

    // Prefer universal recorder mode in Brave/Firefox or after SpeechRecognition network failure
    let savedEngine = "";
    try {
      savedEngine = window.localStorage.getItem(ENGINE_KEY) ?? "";
    } catch {
      // Ignore storage access errors
    }

    if (!SpeechCtor || activeEngine === "recorder" || savedEngine === "recorder") {
      void startRecorderListening();
      return;
    }

    stopSpeaking();
    stopListening(true);
    finalBufferRef.current = "";
    sentForSessionRef.current = false;
    setTranscript("");
    setStatusNote(null);

    const rec = new SpeechCtor();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;

    rec.onresult = (event) => {
      let interim = "";
      let finalText = finalBufferRef.current;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const chunk = event.results[i][0]?.transcript ?? "";
        if (event.results[i].isFinal) {
          finalText += `${chunk} `;
        } else {
          interim += chunk;
        }
      }
      finalBufferRef.current = finalText;
      const combined = `${finalText}${interim}`.trim();
      setTranscript(combined);

      clearSilenceTimer();
      if (combined) {
        silenceTimerRef.current = setTimeout(() => {
          if (!sentForSessionRef.current && combined.trim()) {
            sentForSessionRef.current = true;
            submitRef.current(combined);
          }
        }, 1600);
      }
    };

    rec.onerror = (event) => {
      if (event.error === "aborted") return;

      // Brave blocks Google's SpeechRecognition endpoint ("network") — seamlessly switch to Gemini MediaRecorder!
      if (event.error === "network" || event.error === "service-not-allowed") {
        try {
          window.localStorage.setItem(ENGINE_KEY, "recorder");
        } catch {
          // Ignore storage access errors
        }
        setActiveEngine("recorder");
        recognitionRef.current = null;
        void startRecorderListening();
        return;
      }

      if (event.error === "no-speech") {
        if (isOpenRef.current) {
          setPhase("idle");
          setStatusNote("Didn't catch anything — tap mic to try again.");
        }
        return;
      }

      setPhase("error");
      if (event.error === "not-allowed") {
        setStatusNote(
          "Microphone access is blocked. Allow Microphone permission in your browser bar.",
        );
      } else if (event.error === "audio-capture") {
        setStatusNote("No microphone was found on this device.");
      } else {
        setStatusNote(`Voice error (${event.error}). Tap mic to try again.`);
      }
    };

    rec.onend = () => {
      recognitionRef.current = null;
      const pending = finalBufferRef.current.trim();
      if (pending && !sentForSessionRef.current && isOpenRef.current) {
        sentForSessionRef.current = true;
        submitRef.current(pending);
      } else if (isOpenRef.current) {
        setPhase((prev) => (prev === "listening" ? "idle" : prev));
      }
    };

    recognitionRef.current = rec;
    try {
      setPhase("listening");
      rec.start();
    } catch {
      recognitionRef.current = null;
      void startRecorderListening();
    }
  }, [activeEngine, clearSilenceTimer, lang, startRecorderListening, stopListening, stopSpeaking]);

  startListeningRef.current = startListening;

  const live = useGeminiLiveVoice({
    lang,
    voiceName,
    projectId: activeProjectId,
    conversationId,
    muted,
    onConversationId: (id) => {
      if (id && id !== conversationId) {
        setConversationId(id);
        onRefreshHistory();
      }
    },
    onUserTranscript: (text, interim) => {
      if (liveTurnResetRef.current) {
        liveTurnResetRef.current = false;
        setLiveModelText("");
        setLiveUserText("");
        liveUserFinalRef.current = "";
        liveCaptionSeenRef.current = false;
        setLiveRevealedChars(0);
        liveRevealFloatRef.current = 0;
      }
      if (interim) {
        liveCaptionSeenRef.current = true;
        const combined = `${liveUserFinalRef.current}${liveUserFinalRef.current ? " " : ""}${text}`.trim();
        setLiveUserText(combined);
      } else {
        liveCaptionSeenRef.current = true;
        liveUserFinalRef.current = `${liveUserFinalRef.current ? `${liveUserFinalRef.current} ` : ""}${text}`.trim();
        setLiveUserText(liveUserFinalRef.current);
        const local = matchLocalVoiceCommand(text);
        if (local) {
          if (local.type === "navigate" && isAllowedVoiceRoute(local.path)) {
            router.push(local.path);
            setStatusNote(`Navigated to ${local.label}`);
          } else if (local.type === "theme") {
            setTheme(local.theme);
            setStatusNote(local.label);
          } else if (local.type === "copilot" && local.action === "close") {
            onClose();
          } else if (local.type === "copilot" && local.action === "open_chat") {
            onSwitchToChat();
          } else if (local.type === "copilot" && local.action === "open_history") {
            onOpenHistory();
          }
        }
      }
    },
    onModelTranscript: (text) => {
      setLiveModelText((prev) => (prev ? `${prev}${text}` : text));
    },
    onPendingAction: (action) => {
      setLivePendingActions((prev) => [
        ...prev.filter((a) => a.tool !== action.tool && a.id !== action.id),
        action,
      ]);
      setStatusNote(
        action.requiresTap
          ? "Tap Confirm on screen to complete this delete action."
          : "Say “confirm” or tap Confirm on screen.",
      );
    },
    onActionResolved: (ev) => {
      setLivePendingActions((prev) =>
        prev.filter((a) => a.id !== ev.id && a.tool !== ev.tool),
      );
      if (ev.status === "confirmed") {
        setStatusNote(
          ev.ok
            ? "Confirmed by voice — done."
            : ev.error || "Could not complete that action.",
        );
        if (
          ev.ok &&
          (ev.tool === "start_task_timer" || ev.tool === "stop_task_timer")
        ) {
          window.dispatchEvent(new CustomEvent("reqly:timer-changed"));
        }
      } else {
        setStatusNote("Cancelled.");
      }
    },
    onTurnComplete: () => {
      liveTurnResetRef.current = true;
    },
    onInterrupted: () => {
      liveTurnResetRef.current = true;
    },
    onFallback: (reason) => {
      if (!isOpenRef.current) return;
      setVoiceMode("classic");
      setStatusNote(reason);
      setTimeout(() => {
        if (isOpenRef.current) startListeningRef.current();
      }, 150);
    },
  });

  // Auto-start listening when opened via user click on the Voice button
  useEffect(() => {
    if (!isOpen) {
      live.stop();
      stopListening(true);
      stopSpeaking();
      setPhase("idle");
      setTranscript("");
      setLiveUserText("");
      liveUserFinalRef.current = "";
      liveCaptionSeenRef.current = false;
      setLiveModelText("");
      setLiveRevealedChars(0);
      liveRevealFloatRef.current = 0;
      setLivePendingActions([]);
      setStatusNote(null);
      return;
    }

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (voiceMode === "live") {
      stopListening(true);
      stopSpeaking();
      void live.start();
    } else {
      live.stop();
      startListening();
    }

    return () => {
      document.body.style.overflow = originalOverflow;
      live.stop();
      stopListening(true);
      stopSpeaking();
    };
  }, [isOpen, voiceMode, startListening, stopListening, stopSpeaking]);

  // Display-only real-time SpeechRecognition sidecar for instant word-by-word user captions in Live mode.
  // Never sends commands or confirms actions — Gemini Live remains the sole source of truth.
  useEffect(() => {
    if (!isOpen || voiceMode !== "live" || live.status !== "listening") return;
    const win = window as SpeechWindow;
    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor) return;

    let cancelled = false;
    let rec: SpeechRecognitionLike | null = null;
    try {
      rec = new SpeechCtor();
      rec.lang = lang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (event) => {
        if (cancelled || liveCaptionSeenRef.current) return;
        let combined = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          combined += `${event.results[i][0]?.transcript ?? ""} `;
        }
        const trimmed = combined.trim();
        if (trimmed) {
          if (liveTurnResetRef.current) {
            liveTurnResetRef.current = false;
            setLiveModelText("");
            liveUserFinalRef.current = "";
            setLiveRevealedChars(0);
            liveRevealFloatRef.current = 0;
          }
          setLiveUserText(trimmed);
        }
      };
      rec.onerror = () => {
        // Silently ignore in Brave / Firefox / when mic is busy
      };
      rec.onend = () => {
        // Do not aggressively loop; restarts naturally on next listening turn
      };
      rec.start();
    } catch {
      rec = null;
    }

    return () => {
      cancelled = true;
      if (rec) {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        try {
          rec.abort();
        } catch {
          // Ignore abort errors
        }
      }
    };
  }, [isOpen, voiceMode, live.status, lang]);

  // Smooth blurry word-by-word reveal synced to Gemini Live audio playback
  useEffect(() => {
    if (voiceMode !== "live" || !liveModelText) return;

    // When muted or speaking finishes, reveal any remaining words cleanly
    if (muted || live.status !== "speaking") {
      if (live.status === "listening" && liveRevealFloatRef.current > 0) {
        liveRevealFloatRef.current = liveModelText.length;
        setLiveRevealedChars(liveModelText.length);
      }
      return;
    }

    let rafId = 0;
    let lastNow = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(64, Math.max(8, now - lastNow));
      lastNow = now;
      const target = liveModelText.length;
      const cur = liveRevealFloatRef.current;
      if (cur < target) {
        // ~15 chars/sec natural speaking cadence, gently catching up if far behind
        const gap = target - cur;
        const speed = gap > 90 ? 28 : 15;
        const next = Math.min(target, cur + (speed * dt) / 1000);
        liveRevealFloatRef.current = next;
        const rounded = Math.ceil(next);
        setLiveRevealedChars((prev) => (rounded > prev ? rounded : prev));
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [voiceMode, liveModelText, live.status, muted]);

  // Keyboard shortcuts: Escape closes, Space toggles mic when not typing
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        stopListening(true);
        stopSpeaking();
        onClose();
      } else if (
        e.code === "Space" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        if (phase === "listening") {
          if (mediaRecorderRef.current?.state === "recording") {
            stopListening(false);
          } else {
            const text = transcript.trim();
            if (text) {
              sentForSessionRef.current = true;
              void handleCommandSubmit(text);
            } else {
              stopListening(true);
              setPhase("idle");
            }
          }
        } else if (phase === "speaking") {
          stopSpeaking();
          startListening();
        } else if (phase !== "thinking" && phase !== "transcribing") {
          startListening();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    handleCommandSubmit,
    isOpen,
    onClose,
    phase,
    startListening,
    stopListening,
    stopSpeaking,
    transcript,
  ]);

  if (!isOpen) return null;

  const toggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      if (next) stopSpeaking();
      try {
        window.localStorage.setItem(MUTE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const toggleLang = () => {
    const order: Array<"en-IN" | "en-US" | "ml-IN"> = ["en-IN", "en-US", "ml-IN"];
    const next = order[(order.indexOf(lang) + 1) % order.length];
    setLang(next);
    try {
      window.localStorage.setItem(LANG_KEY, next);
    } catch {
      // Ignore storage errors
    }
    if (voiceMode === "live" && isOpen) {
      setLiveUserText("");
      liveUserFinalRef.current = "";
      liveCaptionSeenRef.current = false;
      setLiveModelText("");
      setLiveRevealedChars(0);
      liveRevealFloatRef.current = 0;
      setTimeout(() => {
        if (isOpenRef.current) void live.start();
      }, 80);
    } else if (phase === "listening") {
      stopListening(true);
      setTimeout(() => startListening(), 120);
    }
  };

  const toggleMode = () => {
    setVoiceMode((prev) => {
      const next = prev === "live" ? "classic" : "live";
      try {
        window.localStorage.setItem(MODE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const cycleVoice = () => {
    const idx = LIVE_VOICES.indexOf(voiceName as (typeof LIVE_VOICES)[number]);
    const next = LIVE_VOICES[(idx + 1) % LIVE_VOICES.length];
    setVoiceName(next);
    try {
      window.localStorage.setItem(VOICE_KEY, next);
    } catch {
      // Ignore storage errors
    }
    if (voiceMode === "live" && isOpen) {
      setLiveUserText("");
      liveUserFinalRef.current = "";
      liveCaptionSeenRef.current = false;
      setLiveModelText("");
      setStatusNote(`Switched voice to ${next}`);
      setTimeout(() => {
        if (isOpenRef.current) void live.start();
      }, 80);
    }
  };

  const effectivePhase: VoicePhase =
    voiceMode === "live"
      ? live.status === "connecting"
        ? "thinking"
        : live.status === "speaking"
          ? "speaking"
          : live.status === "listening"
            ? "listening"
            : live.status === "error"
              ? "error"
              : "idle"
      : phase;

  const effectiveMicLevel = voiceMode === "live" ? live.micLevel : micLevel;

  const badgeLabel =
    voiceMode === "live"
      ? live.status === "connecting"
        ? "Connecting"
        : live.status === "speaking"
          ? "Speaking"
          : live.status === "listening"
            ? "Live"
            : live.status === "error"
              ? "Paused"
              : "Ready"
      : phase === "listening"
        ? activeEngine === "recorder"
          ? "Recording"
          : "Listening"
        : phase === "transcribing"
          ? "Transcribing"
          : phase === "thinking"
            ? "Thinking"
            : phase === "speaking"
              ? "Speaking"
              : phase === "error"
                ? "Paused"
                : supported
                  ? "Ready"
                  : "Type Mode";

  const handleConfirmClick = async () => {
    if (!lastReply || confirming) return;
    setConfirming(true);
    try {
      await onConfirmAction(lastReply);
      setLastReply((prev) => (prev ? { ...prev, pendingActions: [] } : null));
      setStatusNote("Changes applied.");
      speak("Done, I've updated your workspace.");
    } finally {
      setConfirming(false);
    }
  };

  const handleMicToggle = () => {
    if (voiceMode === "live") {
      if (live.status === "speaking") {
        live.interrupt();
      } else if (live.status === "listening" || live.status === "connecting") {
        live.stop();
      } else {
        void live.start();
      }
      return;
    }
    if (phase === "listening") {
      if (mediaRecorderRef.current?.state === "recording") {
        stopListening(false);
      } else {
        const text = transcript.trim();
        if (text) {
          sentForSessionRef.current = true;
          void handleCommandSubmit(text);
        } else {
          stopListening(true);
          setPhase("idle");
        }
      }
    } else if (phase === "speaking") {
      stopSpeaking();
      startListening();
    } else if (phase !== "thinking" && phase !== "transcribing") {
      startListening();
    }
  };

  const barMultipliers = [0.65, 0.9, 1.0, 0.85, 0.6];

  return (
    <div
      className="reqly-halo-stage fixed inset-0 z-[96] flex flex-col justify-between"
      role="dialog"
      aria-modal="true"
      aria-label="REQly Voice Control"
    >
      {/* Ambient Radial Vignette Backdrop */}
      <div
        className="reqly-halo-backdrop fixed inset-0 transition-opacity duration-300"
        onClick={() => {
          stopListening(true);
          stopSpeaking();
          onClose();
        }}
      />

      {/* Top Floating Micro Control Pills */}
      <div className="relative z-10 flex items-center justify-between gap-2 px-3 sm:px-6 pt-3 sm:pt-5 pointer-events-none">
        <div className="reqly-halo-action-pill pointer-events-auto flex items-center gap-2 rounded-full pl-2 pr-3 py-1.5 text-xs">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-gradient-to-tr from-[#C2410C] to-[#F97316] text-white shadow-sm shadow-orange-500/30">
            <Mic size={13} />
          </span>
          <span className="font-semibold text-white tracking-tight whitespace-nowrap">
            REQly Voice
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium whitespace-nowrap ${
              phase === "listening"
                ? "bg-orange-500/20 border-orange-400/50 text-orange-200"
                : phase === "thinking" || phase === "transcribing"
                  ? "bg-amber-500/15 border-amber-400/40 text-amber-200"
                  : phase === "speaking"
                    ? "bg-orange-500/18 border-orange-400/45 text-orange-200"
                    : "bg-white/5 border-white/15 text-stone-300"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                phase === "listening"
                  ? "bg-orange-400 animate-ping"
                  : phase === "thinking" || phase === "transcribing"
                    ? "bg-amber-300 animate-pulse"
                    : phase === "speaking"
                      ? "bg-[#FB923C] animate-pulse"
                      : "bg-stone-400"
              }`}
            />
            {badgeLabel}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          {voiceMode === "live" && (
            <button
              type="button"
              onClick={cycleVoice}
              className="reqly-halo-action-pill rounded-full px-2.5 py-1.5 text-[11px] font-mono text-stone-200 transition cursor-pointer"
              title="Cycle Gemini Live voice"
            >
              {voiceName}
            </button>
          )}

          <button
            type="button"
            onClick={toggleMode}
            className="reqly-halo-action-pill rounded-full px-2.5 py-1.5 text-[11px] font-mono text-stone-200 transition cursor-pointer"
            title="Switch between Live streaming and Classic voice mode"
          >
            {voiceMode === "live" ? "LIVE" : "CLASSIC"}
          </button>

          <button
            type="button"
            onClick={toggleLang}
            className="reqly-halo-action-pill rounded-full px-2.5 py-1.5 text-[11px] font-mono text-stone-200 transition cursor-pointer"
            title="Switch voice recognition language"
          >
            {lang === "ml-IN" ? "ML-IN" : lang === "en-IN" ? "EN-IN" : "EN-US"}
          </button>

          <button
            type="button"
            onClick={toggleMute}
            className="reqly-halo-action-pill rounded-full p-1.5 text-stone-200 transition cursor-pointer"
            title={muted ? "Unmute spoken replies" : "Mute spoken replies"}
            aria-label={muted ? "Unmute spoken replies" : "Mute spoken replies"}
          >
            {muted ? <VolumeX size={15} className="text-stone-400" /> : <Volume2 size={15} className="text-[#FB923C]" />}
          </button>

          <button
            type="button"
            onClick={() => {
              stopListening(true);
              stopSpeaking();
              onSwitchToChat();
            }}
            className="reqly-halo-action-pill flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-stone-100 transition cursor-pointer"
            title="Open full Copilot chat"
          >
            <MessageSquare size={13} className="text-[#FB923C]" />
            <span className="hidden sm:inline">Chat</span>
          </button>

          <button
            type="button"
            onClick={() => {
              stopListening(true);
              stopSpeaking();
              onClose();
            }}
            className="reqly-halo-action-pill rounded-full p-1.5 text-stone-300 hover:text-white transition cursor-pointer"
            title="Close voice (Esc)"
            aria-label="Close voice control"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Central Living Voice Stage */}
      <div
        className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center px-4 sm:px-6 text-center gap-5 overflow-y-auto reqly-no-scrollbar"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            stopListening(true);
            stopSpeaking();
            onClose();
          }
        }}
      >
        {/* Interactive State Centerpiece */}
        <button
          type="button"
          onClick={handleMicToggle}
          className="relative flex h-28 w-56 sm:h-32 sm:w-64 items-center justify-center rounded-full focus:outline-none cursor-pointer group"
          aria-label={
            phase === "listening"
              ? "Stop listening and send command"
              : phase === "speaking"
                ? "Stop speaking and listen again"
                : "Start listening"
          }
        >
          <div
            className={`absolute inset-x-4 inset-y-2 rounded-full blur-3xl pointer-events-none transition-all duration-500 ${
              effectivePhase === "listening"
                ? "bg-orange-500/35 opacity-100 scale-105"
                : effectivePhase === "speaking"
                  ? "bg-orange-500/30 opacity-100 scale-105"
                  : effectivePhase === "thinking" || effectivePhase === "transcribing"
                    ? "bg-amber-500/25 opacity-100"
                    : "bg-orange-500/18 opacity-80"
            }`}
          />

          {effectivePhase === "listening" || effectivePhase === "speaking" ? (
            /* Enhanced Frameless Firefly Arc (7 luminous sparks + whisper filament) */
            <div className="relative flex h-24 w-48 sm:w-56 items-center justify-center" aria-hidden="true">
              {/* Micro ambient dust particles */}
              <span
                className="reqly-firefly-drift absolute left-9 top-6 h-1 w-1 rounded-full bg-amber-200/70"
                style={{ animationDelay: "0.35s" }}
              />
              <span
                className="reqly-firefly-drift absolute right-10 top-5 h-1 w-1 rounded-full bg-amber-200/70"
                style={{ animationDelay: "1.1s" }}
              />

              {/* 7 Arched Luminous Fireflies */}
              <div className="relative flex items-center justify-center gap-3.5 sm:gap-4">
                {[
                  { size: "h-1.5 w-1.5", offset: 22, delay: 0.0, weight: 0.55 },
                  { size: "h-2 w-2", offset: 9, delay: 0.18, weight: 0.75 },
                  { size: "h-2.5 w-2.5", offset: -2, delay: 0.36, weight: 0.92 },
                  { size: "h-3.5 w-3.5", offset: -8, delay: 0.54, weight: 1.15 },
                  { size: "h-2.5 w-2.5", offset: -2, delay: 0.72, weight: 0.92 },
                  { size: "h-2 w-2", offset: 9, delay: 0.9, weight: 0.75 },
                  { size: "h-1.5 w-1.5", offset: 22, delay: 1.08, weight: 0.55 },
                ].map((spark, idx) => {
                  const isCenter = idx === 3;
                  const reactive =
                    effectivePhase === "listening" &&
                    (voiceMode === "live" || activeEngine === "recorder");
                  const dynamicLift = reactive
                    ? Math.round(effectiveMicLevel * 18 * spark.weight)
                    : 0;
                  const dynamicScale = reactive
                    ? +(0.88 + effectiveMicLevel * 0.55 * spark.weight).toFixed(2)
                    : undefined;
                  return (
                    <span
                      key={idx}
                      className={`${spark.size} rounded-full transition-transform duration-100 ${
                        reactive ? "" : "reqly-firefly-spark"
                      } ${
                        isCenter
                          ? "bg-[#FEF3C7] shadow-[0_0_22px_#FDE68A,0_0_34px_rgba(249,115,22,0.75)]"
                          : "bg-[#FB923C] shadow-[0_0_16px_rgba(249,115,22,0.9)]"
                      }`}
                      style={
                        reactive
                          ? {
                              marginTop: `${spark.offset}px`,
                              transform: `translateY(-${dynamicLift}px) scale(${dynamicScale})`,
                              opacity: 0.7 + Math.min(0.3, effectiveMicLevel * 0.5),
                            }
                          : {
                              marginTop: `${spark.offset}px`,
                              animationDelay: `${spark.delay}s`,
                            }
                      }
                    />
                  );
                })}
              </div>
            </div>
          ) : effectivePhase === "thinking" || effectivePhase === "transcribing" ? (
            /* Frameless Swirling Firefly Cluster (cohesive thinking state — no box!) */
            <div className="relative flex h-24 w-24 items-center justify-center" aria-hidden="true">
              {/* Outer orbit ring of 3 warm sparks */}
              <div className="reqly-firefly-orbit absolute inset-1">
                <span className="absolute top-0 left-1/2 -translate-x-1/2 h-2.5 w-2.5 rounded-full bg-[#FEF3C7] shadow-[0_0_16px_#FDE68A,0_0_24px_rgba(249,115,22,0.7)]" />
                <span className="absolute bottom-2.5 left-1.5 h-2 w-2 rounded-full bg-[#FB923C] shadow-[0_0_14px_rgba(249,115,22,0.85)]" />
                <span className="absolute bottom-2.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[#F97316] shadow-[0_0_12px_rgba(249,115,22,0.8)]" />
              </div>
              {/* Inner counter-orbiting duo */}
              <div className="reqly-firefly-orbit-slow absolute inset-5">
                <span className="absolute top-0 left-1/2 -translate-x-1/2 h-1.5 w-1.5 rounded-full bg-[#FDE68A] shadow-[0_0_12px_#FB923C]" />
                <span className="absolute bottom-0 left-1/2 -translate-x-1/2 h-1.5 w-1.5 rounded-full bg-[#FB923C] shadow-[0_0_10px_#F97316]" />
              </div>
              {/* Soft breathing core pearl */}
              <span className="h-2 w-2 rounded-full bg-[#FEF3C7]/90 shadow-[0_0_18px_#F97316] animate-pulse" />
            </div>
          ) : (
            <div className="reqly-hero-visor relative flex h-16 w-28 sm:h-16 sm:w-32 items-center justify-center rounded-full transition-transform group-hover:scale-105 active:scale-95">
              <div className="reqly-visor-look flex items-center gap-4" aria-hidden="true">
                <span className="reqly-visor-eye block h-4 w-3.5 rounded-full bg-gradient-to-b from-[#FEF3C7] to-[#FB923C] shadow-[0_0_14px_#F97316]" />
                <span className="reqly-visor-eye block h-4 w-3.5 rounded-full bg-gradient-to-b from-[#FEF3C7] to-[#FB923C] shadow-[0_0_14px_#F97316]" />
              </div>
            </div>
          )}
        </button>

        {/* Live Transcript / Status Caption */}
        <div className="max-w-[640px] w-full space-y-2">
          {voiceMode === "live" ? (
            <div className="space-y-3">
              {live.status === "connecting" && (
                <p className="reqly-shimmer-text text-base sm:text-lg font-medium">
                  Connecting live voice…
                </p>
              )}
              {live.status === "error" && (
                <p className="text-base sm:text-lg font-medium text-amber-300">
                  {live.errorNote || statusNote || "Live voice paused. Tap mic to reconnect."}
                </p>
              )}
              {live.status !== "connecting" && live.status !== "error" && (
                <>
                  {liveUserText ? (
                    <div
                      className="max-h-[4rem] overflow-hidden flex flex-col justify-end mx-auto max-w-[540px]"
                      style={{
                        maskImage:
                          "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 35%, black 100%)",
                        WebkitMaskImage:
                          "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 35%, black 100%)",
                      }}
                    >
                      <p className="text-xs sm:text-[13px] font-sans italic tracking-wide text-amber-200/80 leading-relaxed">
                        {liveUserText}
                      </p>
                    </div>
                  ) : (
                    <p className="text-base sm:text-lg font-medium tracking-tight text-stone-300">
                      Always listening… just talk or interrupt anytime
                    </p>
                  )}
                  {liveModelText && (
                    <p className="text-sm sm:text-base text-stone-100 leading-relaxed whitespace-pre-line font-normal drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)]">
                      {(() => {
                        const tokens = liveModelText.split(/(\s+)/);
                        let offset = 0;
                        return tokens.map((tok, idx) => {
                          const wordStart = offset;
                          offset += tok.length;
                          if (/^\s+$/.test(tok)) {
                            return <React.Fragment key={idx}>{tok}</React.Fragment>;
                          }
                          const visible =
                            muted ||
                            live.status !== "speaking" ||
                            wordStart < liveRevealedChars;
                          return (
                            <span
                              key={idx}
                              className={`reqly-word ${visible ? "reqly-word-visible" : "reqly-word-hidden"}`}
                            >
                              {tok}
                            </span>
                          );
                        });
                      })()}
                    </p>
                  )}
                </>
              )}

              {livePendingActions.length > 0 && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 p-3 space-y-2 text-left max-w-[460px] mx-auto">
                  <div className="flex items-start gap-2 text-amber-200">
                    <ShieldAlert size={14} className="shrink-0 mt-0.5 text-amber-400" />
                    <ul className="text-xs space-y-0.5">
                      {livePendingActions.map((act) => (
                        <li key={act.id}>
                          • {ACTION_LABELS[act.tool] ?? act.tool.replace(/_/g, " ")}
                          {typeof act.args?.title === "string" ? `: “${act.args.title}”` : ""}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={confirming}
                      onClick={async () => {
                        setConfirming(true);
                        try {
                          for (const act of livePendingActions) {
                            const ok = await live.confirmAction(act.id);
                            if (
                              ok &&
                              (act.tool === "start_task_timer" ||
                                act.tool === "stop_task_timer")
                            ) {
                              window.dispatchEvent(
                                new CustomEvent("reqly:timer-changed"),
                              );
                            }
                          }
                          setLivePendingActions([]);
                          setStatusNote("Changes applied.");
                        } finally {
                          setConfirming(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#F97316] hover:bg-[#EA580C] px-3 py-1.5 text-xs font-semibold text-white transition cursor-pointer disabled:opacity-50"
                    >
                      <Check size={12} />
                      <span>Confirm & Execute</span>
                    </button>
                    <button
                      type="button"
                      disabled={confirming}
                      onClick={() => {
                        for (const act of livePendingActions) live.dismissAction(act.id);
                        setLivePendingActions([]);
                      }}
                      className="rounded-full border border-white/15 px-3 py-1.5 text-xs text-stone-300 hover:text-white transition cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {live.status === "listening" && !liveUserText && !liveModelText && (
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                  {[
                    "List active tasks",
                    "Any open bugs?",
                    "Who is working on what?",
                    "Open flow map",
                  ].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => {
                        const local = matchLocalVoiceCommand(sample);
                        if (local && local.type === "navigate" && isAllowedVoiceRoute(local.path)) {
                          router.push(local.path);
                          setStatusNote(`Navigated to ${local.label}`);
                          return;
                        }
                        setLiveUserText(sample);
                        live.sendText(sample);
                      }}
                      className="reqly-halo-action-pill rounded-full px-3 py-1.5 text-[11px] font-medium text-stone-300 hover:text-white transition cursor-pointer"
                    >
                      “{sample}”
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
          {phase === "listening" && (
            <p className="text-lg sm:text-2xl font-medium tracking-tight text-white min-h-[2rem]">
              {transcript ? (
                <>“{transcript}”</>
              ) : activeEngine === "recorder" ? (
                <span className="text-stone-300">Listening… speak now, pauses auto-send</span>
              ) : (
                <span className="text-stone-400">Listening… speak a command or question</span>
              )}
            </p>
          )}

          {phase === "transcribing" && (
            <p className="reqly-shimmer-text text-base sm:text-lg font-medium">
              Transcribing your voice…
            </p>
          )}

          {phase === "thinking" && (
            <div className="space-y-1">
              {lastCommand && <p className="text-xs text-stone-400">“{lastCommand}”</p>}
            </div>
          )}

          {phase !== "listening" &&
            phase !== "thinking" &&
            phase !== "transcribing" &&
            lastReply && (
              <div className="reqly-halo-rise px-2 py-2 text-center space-y-3.5 mx-auto max-w-[620px]">
                {lastCommand && (
                  <p className="text-xs font-mono text-stone-400/90 truncate">
                    “{lastCommand}”
                  </p>
                )}
                <p className="text-base sm:text-lg text-stone-100 leading-relaxed whitespace-pre-line font-normal drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)]">
                  {(() => {
                    const full = spokenText || toSpokenSummary(lastReply.content);
                    const tokens = full.split(/(\s+)/);
                    let offset = 0;
                    return tokens.map((tok, idx) => {
                      const wordStart = offset;
                      offset += tok.length;
                      if (/^\s+$/.test(tok)) {
                        return <React.Fragment key={idx}>{tok}</React.Fragment>;
                      }
                      const visible = phase !== "speaking" || wordStart < revealedChars;
                      return (
                        <span
                          key={idx}
                          className={`reqly-word ${visible ? "reqly-word-visible" : "reqly-word-hidden"}`}
                        >
                          {tok}
                        </span>
                      );
                    });
                  })()}
                </p>

                {lastReply.pendingActions && lastReply.pendingActions.length > 0 && (
                  <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 p-3 space-y-2">
                    <div className="flex items-start gap-2 text-amber-200">
                      <ShieldAlert size={14} className="shrink-0 mt-0.5 text-amber-400" />
                      <ul className="text-xs space-y-0.5">
                        {lastReply.pendingActions.map((act, idx) => (
                          <li key={`${act.tool}-${idx}`}>
                            • {ACTION_LABELS[act.tool] ?? act.tool.replace(/_/g, " ")}
                            {typeof act.args?.title === "string" ? `: “${act.args.title}”` : ""}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={confirming}
                        onClick={() => void handleConfirmClick()}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#F97316] hover:bg-[#EA580C] px-3 py-1.5 text-xs font-semibold text-white transition cursor-pointer disabled:opacity-50"
                      >
                        <Check size={12} />
                        <span>Confirm & Execute</span>
                      </button>
                      <button
                        type="button"
                        disabled={confirming}
                        onClick={() => {
                          onDismissAction(lastReply.id);
                          setLastReply((prev) =>
                            prev ? { ...prev, pendingActions: [] } : null,
                          );
                        }}
                        className="rounded-full border border-white/15 px-3 py-1.5 text-xs text-stone-300 hover:text-white transition cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2 text-[11px] text-stone-400">
                    {sourceCount > 0 && (
                      <span className="rounded-full bg-orange-500/12 border border-orange-500/25 px-2 py-0.5 text-[10px] text-[#FB923C]">
                        {sourceCount} source{sourceCount === 1 ? "" : "s"}
                      </span>
                    )}
                    {phase === "speaking" && (
                      <button
                        type="button"
                        onClick={() => {
                          manualAudioStopRef.current = true;
                          stopSpeaking();
                          setRevealedChars(spokenText.length);
                          setPhase("idle");
                        }}
                        className="inline-flex items-center gap-1 text-[#FB923C] hover:text-[#FDE68A] cursor-pointer"
                      >
                        <Square size={10} /> Stop audio
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      stopListening(true);
                      stopSpeaking();
                      onSwitchToChat();
                    }}
                    className="text-[11px] font-medium text-[#FB923C] hover:text-[#FDE68A] transition cursor-pointer"
                  >
                    Open full reply in chat →
                  </button>
                </div>
              </div>
            )}

          {phase !== "listening" &&
            phase !== "thinking" &&
            phase !== "transcribing" &&
            !lastReply && (
              <div className="space-y-1.5">
                <p className="text-lg sm:text-xl font-semibold text-white tracking-tight">
                  {statusNote || "Try saying a command"}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                  {[
                    "Open flow map",
                    "List active tasks",
                    "Any open bugs?",
                    "Switch to light mode",
                  ].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => void handleCommandSubmit(sample)}
                      className="reqly-halo-action-pill rounded-full px-3 py-1.5 text-[11px] font-medium text-stone-300 hover:text-white transition cursor-pointer"
                    >
                      “{sample}”
                    </button>
                  ))}
                </div>
              </div>
            )}

          {lastReply && statusNote && (
            <p className="text-xs text-amber-300/90 pt-1">{statusNote}</p>
          )}
            </>
          )}
        </div>
      </div>

      {/* Bottom Centered Voice Trigger */}
      <div className="relative z-10 w-full flex flex-col items-center gap-3 px-3 sm:px-6 pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] sm:pb-7 pt-2 pointer-events-none">
        <button
          type="button"
          onClick={handleMicToggle}
          className={`pointer-events-auto grid h-14 w-14 place-items-center rounded-full text-white transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer ${
            phase === "listening"
              ? "bg-rose-500 hover:bg-rose-600 shadow-[0_0_28px_rgba(244,63,94,0.55)]"
              : supported
                ? "bg-[#F97316] hover:bg-[#EA580C] shadow-[0_0_26px_rgba(249,115,22,0.5)]"
                : "bg-zinc-700"
          }`}
          aria-label={phase === "listening" ? "Stop listening" : "Start listening"}
        >
          {phase === "listening" ? (
            <Square size={18} className="fill-current" />
          ) : supported ? (
            <Mic size={22} />
          ) : (
            <MicOff size={20} />
          )}
        </button>

        <div className="flex items-center justify-center gap-3 text-[10px] text-stone-500 font-mono">
          <span>Space to talk</span>
          <span>·</span>
          <span>Alt+V anywhere</span>
          <span>·</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
}
