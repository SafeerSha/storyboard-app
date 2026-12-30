"use client";

import React, { useCallback, useEffect, useState } from "react";

const STICKER_STORAGE_KEY = "reqly-user-sticker-index";
const STICKER_CHANGE_EVENT = "reqly:avatar-sticker-changed";

export const DEV_STICKER_NAMES = [
  "Shades",
  "Headphones",
  "Astronaut",
  "Cap",
  "Beanie",
  "Glasses",
  "Hoodie",
  "Visor",
] as const;

export const DEV_STICKER_COUNT = DEV_STICKER_NAMES.length;

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

export function getStickerIndex(seed: string, offset = 0): number {
  const safeOffset = Number.isFinite(offset) ? Math.abs(Math.trunc(offset)) : 0;
  return (hashSeed(seed || "reqly") + safeOffset) % DEV_STICKER_COUNT;
}

interface DevStickerAvatarProps {
  seed: string;
  offset?: number;
  stickerIndex?: number | null;
  size?: number;
  className?: string;
}

export function DevStickerAvatar({
  seed,
  offset = 0,
  stickerIndex,
  size = 42,
  className,
}: DevStickerAvatarProps) {
  const index =
    typeof stickerIndex === "number" &&
    Number.isInteger(stickerIndex) &&
    stickerIndex >= 0 &&
    stickerIndex < DEV_STICKER_COUNT
      ? stickerIndex
      : getStickerIndex(seed, offset);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Dark obsidian frame with crisp orange border */}
      <rect
        x="3.5"
        y="3.5"
        width="57"
        height="57"
        rx="18"
        fill="#14100D"
        stroke="#F97316"
        strokeWidth="2.6"
      />

      {index === 0 && (
        <>
          {/* Shades Dev */}
          <rect x="7" y="7" width="50" height="50" rx="15" fill="#14100D" />
          <circle cx="32" cy="36" r="15" fill="#FEF3C7" />
          <path d="M18 26Q32 14 46 26Z" fill="#4B3626" stroke="#785A42" strokeWidth="1.2" />
          <rect x="19" y="30" width="11" height="7" rx="3" fill="#1C1917" />
          <rect x="34" y="30" width="11" height="7" rx="3" fill="#1C1917" />
          <line x1="30" y1="33" x2="34" y2="33" stroke="#1C1917" strokeWidth="2.2" />
          <path d="M21.5 32.5H24.5" stroke="#FFFBEB" strokeWidth="1.4" strokeLinecap="round" opacity="0.65" />
          <path d="M36.5 32.5H39.5" stroke="#FFFBEB" strokeWidth="1.4" strokeLinecap="round" opacity="0.65" />
          <path d="M27 43Q32 46 37 42" stroke="#1C1917" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        </>
      )}

      {index === 1 && (
        <>
          {/* Headphones Dev */}
          <rect x="7" y="7" width="50" height="50" rx="15" fill="#14100D" />
          <path d="M16 35C16 21 48 21 48 35" stroke="#FB923C" strokeWidth="4.5" fill="none" strokeLinecap="round" />
          <circle cx="32" cy="37" r="14" fill="#FFEDD5" />
          <rect x="13" y="31" width="6" height="12" rx="3" fill="#EC4899" />
          <rect x="45" y="31" width="6" height="12" rx="3" fill="#EC4899" />
          <circle cx="27" cy="36" r="2.2" fill="#18181B" />
          <circle cx="37" cy="36" r="2.2" fill="#18181B" />
          <circle cx="23" cy="40.5" r="2.2" fill="#FB7185" opacity="0.45" />
          <circle cx="41" cy="40.5" r="2.2" fill="#FB7185" opacity="0.45" />
          <path d="M28 42Q32 45 36 42" stroke="#18181B" strokeWidth="2" strokeLinecap="round" fill="none" />
        </>
      )}

      {index === 2 && (
        <>
          {/* Astronaut Dev */}
          <rect x="7" y="7" width="50" height="50" rx="15" fill="#14100D" />
          <circle cx="17" cy="17" r="1.8" fill="#FDE68A" />
          <circle cx="48" cy="16" r="1.4" fill="#FDE68A" />
          <circle cx="49" cy="47" r="1.5" fill="#BAE6FD" opacity="0.8" />
          <circle cx="32" cy="34" r="16.5" fill="#F8FAFC" />
          <rect x="20" y="25" width="24" height="16" rx="8" fill="#0F172A" />
          <circle cx="27" cy="33" r="2.6" fill="#FB923C" />
          <circle cx="37" cy="33" r="2.6" fill="#FB923C" />
          <path d="M24 28.5Q27 27 30 28.5" stroke="#FFF7ED" strokeWidth="1.4" strokeLinecap="round" opacity="0.45" />
        </>
      )}

      {index === 3 && (
        <>
          {/* Cap Techie Dev */}
          <rect x="7" y="7" width="50" height="50" rx="15" fill="#14100D" />
          <circle cx="32" cy="37" r="14" fill="#FDE68A" />
          <path d="M17 29C17 17.5 47 17.5 47 29Z" fill="#EF4444" />
          <rect x="17" y="26.5" width="35" height="4.2" rx="2.1" fill="#DC2626" />
          <circle cx="27" cy="36" r="2.3" fill="#1C1917" />
          <circle cx="37" cy="36" r="2.3" fill="#1C1917" />
          <path d="M27 43Q32 46 37 43" stroke="#1C1917" strokeWidth="2" strokeLinecap="round" fill="none" />
        </>
      )}

      {index === 4 && (
        <>
          {/* Beanie Dev */}
          <rect x="7" y="7" width="50" height="50" rx="15" fill="#14100D" />
          <circle cx="32" cy="38" r="14" fill="#FFEDD5" />
          <path d="M17 30C17 16 47 16 47 30Z" fill="#F97316" />
          <rect x="15" y="27" width="34" height="6" rx="3" fill="#EA580C" />
          <circle cx="32" cy="15.5" r="3.2" fill="#FDBA74" />
          <circle cx="26.5" cy="38" r="4" stroke="#1C1917" strokeWidth="2" fill="none" />
          <circle cx="37.5" cy="38" r="4" stroke="#1C1917" strokeWidth="2" fill="none" />
          <line x1="30.5" y1="38" x2="33.5" y2="38" stroke="#1C1917" strokeWidth="2" />
          <circle cx="26.5" cy="38" r="1.4" fill="#1C1917" />
          <circle cx="37.5" cy="38" r="1.4" fill="#1C1917" />
          <path d="M28.5 45Q32 47.5 35.5 45" stroke="#1C1917" strokeWidth="2" strokeLinecap="round" fill="none" />
        </>
      )}

      {index === 5 && (
        <>
          {/* Glasses & Wink Coder */}
          <rect x="7" y="7" width="50" height="50" rx="15" fill="#14100D" />
          <circle cx="32" cy="37" r="14.5" fill="#FED7AA" />
          <path d="M17 30C18 19 30 16 36 20C42 18 47 22 47 31C42 25 25 24 17 30Z" fill="#7C3AED" />
          <rect x="21" y="32" width="9.5" height="7" rx="2.5" stroke="#1E1B4B" strokeWidth="2.1" fill="#FFFFFF" fillOpacity="0.3" />
          <rect x="33.5" y="32" width="9.5" height="7" rx="2.5" stroke="#1E1B4B" strokeWidth="2.1" fill="#FFFFFF" fillOpacity="0.3" />
          <line x1="30.5" y1="35.5" x2="33.5" y2="35.5" stroke="#1E1B4B" strokeWidth="2" />
          <circle cx="25.8" cy="35.5" r="1.7" fill="#1E1B4B" />
          <path d="M36 35.8Q38.2 33.8 40.4 35.8" stroke="#1E1B4B" strokeWidth="2" strokeLinecap="round" fill="none" />
          <path d="M28 44Q32 46.5 36 43.5" stroke="#1E1B4B" strokeWidth="2" strokeLinecap="round" fill="none" />
        </>
      )}

      {index === 6 && (
        <>
          {/* Hoodie Hacker */}
          <rect x="7" y="7" width="50" height="50" rx="15" fill="#14100D" />
          <path d="M14 52C14 36 20 15 32 15C44 15 50 36 50 52Z" fill="#EA580C" />
          <ellipse cx="32" cy="35" rx="11.5" ry="12" fill="#0B0907" />
          <rect x="24" y="32" width="5" height="3.2" rx="1.6" fill="#38BDF8" />
          <rect x="35" y="32" width="5" height="3.2" rx="1.6" fill="#38BDF8" />
          <path d="M27.5 41.5Q32 44 36.5 41.5" stroke="#FDE68A" strokeWidth="1.8" strokeLinecap="round" fill="none" opacity="0.7" />
        </>
      )}

      {index === 7 && (
        <>
          {/* Cyber Visor Dev */}
          <rect x="7" y="7" width="50" height="50" rx="15" fill="#14100D" />
          <line x1="32" y1="12" x2="32" y2="19" stroke="#FDE68A" strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="32" cy="11.5" r="2.6" fill="#FDE68A" />
          <rect x="17" y="19" width="30" height="29" rx="12" fill="#26201B" stroke="#3F342B" strokeWidth="1.2" />
          <rect x="20" y="27" width="24" height="10" rx="5" fill="#F97316" />
          <rect x="23.5" y="30" width="4.5" height="4.5" rx="2.25" fill="#FFF7ED" />
          <rect x="36" y="30" width="4.5" height="4.5" rx="2.25" fill="#FFF7ED" />
          <path d="M27 42H37" stroke="#5EEAD4" strokeWidth="2.2" strokeLinecap="round" opacity="0.8" />
        </>
      )}
    </svg>
  );
}

function parseStickerIndex(raw: unknown): number | null {
  const parsed =
    typeof raw === "number"
      ? raw
      : typeof raw === "string"
      ? Number.parseInt(raw, 10)
      : Number.NaN;
  if (!Number.isInteger(parsed) || parsed < 0 || parsed >= DEV_STICKER_COUNT) {
    return null;
  }
  return parsed;
}

export function useAvatarSticker(
  seed: string,
  options?: { syncServer?: boolean }
) {
  const syncServer = options?.syncServer ?? true;
  const [stickerIndex, setStickerIndex] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    try {
      const saved = parseStickerIndex(
        window.localStorage.getItem(STICKER_STORAGE_KEY)
      );
      if (saved !== null) setStickerIndex(saved);
    } catch {
      // Ignore storage access errors
    }

    if (syncServer) {
      fetch("/api/settings/avatar-sticker", {
        headers: { "x-skip-loader": "1" },
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (cancelled || !data) return;
          const val = parseStickerIndex(data.avatarSticker);
          if (val !== null) {
            setStickerIndex(val);
            try {
              window.localStorage.setItem(STICKER_STORAGE_KEY, String(val));
            } catch {
              // Ignore storage access errors
            }
          }
        })
        .catch(() => {
          // Keep local fallback if offline or before migration deploy
        });
    }

    const handleCustomChange = (e: Event) => {
      const detail = (e as CustomEvent<{ avatarSticker?: unknown }>).detail;
      const next = parseStickerIndex(detail?.avatarSticker);
      if (next !== null) setStickerIndex(next);
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key !== STICKER_STORAGE_KEY) return;
      setStickerIndex(parseStickerIndex(e.newValue));
    };

    window.addEventListener(STICKER_CHANGE_EVENT, handleCustomChange);
    window.addEventListener("storage", handleStorage);
    return () => {
      cancelled = true;
      window.removeEventListener(STICKER_CHANGE_EVENT, handleCustomChange);
      window.removeEventListener("storage", handleStorage);
    };
  }, [syncServer]);

  const shuffleSticker = useCallback(() => {
    const current = stickerIndex ?? getStickerIndex(seed, 0);
    const step =
      1 + Math.floor(Math.random() * Math.max(1, DEV_STICKER_COUNT - 1));
    const next = (current + step) % DEV_STICKER_COUNT;
    setStickerIndex(next);
    try {
      window.localStorage.setItem(STICKER_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage access errors
    }
    window.dispatchEvent(
      new CustomEvent(STICKER_CHANGE_EVENT, {
        detail: { avatarSticker: next },
      })
    );
    if (syncServer) {
      fetch("/api/settings/avatar-sticker", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-skip-loader": "1" },
        body: JSON.stringify({ avatarSticker: next }),
      }).catch(() => {
        // Keep local update smoothly if request fails
      });
    }
  }, [seed, stickerIndex, syncServer]);

  const resolvedIndex = stickerIndex ?? getStickerIndex(seed, 0);

  return { stickerIndex, resolvedIndex, shuffleSticker };
}
