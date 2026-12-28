"use client";

import { io, type Socket } from "socket.io-client";

let socketInstance: Socket | null = null;

function resolveSocketUrl(): string {
  const configured = (process.env.NEXT_PUBLIC_SOCKET_URL || "").trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (typeof window !== "undefined") {
    const { protocol, hostname } = window.location;
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return `${protocol}//${hostname}:4000`;
    }
    return window.location.origin;
  }
  return "http://localhost:4000";
}

export function getRealtimeSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io(resolveSocketUrl(), {
      withCredentials: true,
      transports: ["websocket", "polling"],
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    });
  } else if (socketInstance.disconnected) {
    socketInstance.connect();
  }
  return socketInstance;
}

export function disconnectRealtimeSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}
