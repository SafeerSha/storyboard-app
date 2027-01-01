"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Download,
  ExternalLink,
  FileText,
  Loader2,
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from "lucide-react";

export interface PreviewableAttachment {
  name: string;
  url: string;
  fileType?: string | null;
  fileSize?: number | null;
  uploadedByName?: string | null;
}

interface AttachmentPreviewModalProps {
  attachment: PreviewableAttachment | null;
  onClose: () => void;
}

type PreviewKind = "image" | "pdf" | "text" | "unsupported";

const SAFE_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "image/bmp",
]);

const TEXT_EXTENSIONS = /\.(txt|md|markdown|csv|json|xml|log|eml|yml|yaml|ini)$/i;
const IMAGE_EXTENSIONS = /\.(png|jpe?g|webp|gif|bmp)$/i;
const PDF_EXTENSION = /\.pdf$/i;

function isSafeUrl(raw: string): boolean {
  const trimmed = (raw || "").trim();
  if (trimmed.startsWith("/")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function classifyPreviewKind(
  name: string,
  mimeType: string | null | undefined,
): PreviewKind {
  const mime = (mimeType || "").toLowerCase().split(";")[0].trim();
  // Explicitly refuse active content (html/svg/xhtml/js) inline
  if (
    mime === "text/html" ||
    mime === "application/xhtml+xml" ||
    mime === "image/svg+xml" ||
    /\.(html?|xhtml|svg|js|mjs|cjs)$/i.test(name)
  ) {
    return "unsupported";
  }
  if (SAFE_IMAGE_MIMES.has(mime) || (!mime && IMAGE_EXTENSIONS.test(name))) {
    return "image";
  }
  if (mime === "application/pdf" || PDF_EXTENSION.test(name)) {
    return "pdf";
  }
  if (
    mime.startsWith("text/plain") ||
    mime === "text/markdown" ||
    mime === "text/csv" ||
    mime === "application/json" ||
    mime === "application/xml" ||
    mime === "message/rfc822" ||
    TEXT_EXTENSIONS.test(name)
  ) {
    return "text";
  }
  return "unsupported";
}

function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AttachmentPreviewModal({
  attachment,
  onClose,
}: AttachmentPreviewModalProps) {
  const [mounted, setMounted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewKind, setPreviewKind] = useState<PreviewKind>("unsupported");
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!attachment) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  }, [attachment, onClose]);

  useEffect(() => {
    if (!attachment) {
      setObjectUrl(null);
      setTextContent(null);
      setError(null);
      setZoom(1);
      return;
    }

    const url = attachment.url?.trim() || "";
    if (!isSafeUrl(url)) {
      setError("Invalid attachment URL");
      setPreviewKind("unsupported");
      return;
    }

    let cancelled = false;
    let createdObjectUrl: string | null = null;
    const controller = new AbortController();

    const initialKind = classifyPreviewKind(attachment.name, attachment.fileType);
    setPreviewKind(initialKind);
    setObjectUrl(null);
    setTextContent(null);
    setError(null);
    setZoom(1);

    if (initialKind === "unsupported") {
      setLoading(false);
      return;
    }

    // Same-origin authenticated API routes are fetched as Blob so we can render
    // inline safely while keeping Content-Disposition: attachment on the server.
    if (url.startsWith("/api/")) {
      setLoading(true);
      fetch(url, {
        credentials: "include",
        signal: controller.signal,
        headers: { "x-skip-loader": "1" },
      })
        .then(async (res) => {
          if (!res.ok) {
            throw new Error(`Unable to load preview (${res.status})`);
          }
          const rawBlob = await res.blob();
          if (cancelled) return;

          const headerMime = (res.headers.get("content-type") || rawBlob.type || "")
            .toLowerCase()
            .split(";")[0]
            .trim();
          const detectedKind = classifyPreviewKind(
            attachment.name,
            headerMime || attachment.fileType,
          );
          setPreviewKind(detectedKind);

          if (detectedKind === "text") {
            const text = await rawBlob.text();
            if (!cancelled) {
              setTextContent(text.slice(0, 200_000));
            }
          } else if (detectedKind === "pdf") {
            const pdfBlob =
              rawBlob.type === "application/pdf"
                ? rawBlob
                : new Blob([rawBlob], { type: "application/pdf" });
            createdObjectUrl = URL.createObjectURL(pdfBlob);
            setObjectUrl(createdObjectUrl);
          } else if (detectedKind === "image") {
            const imgMime = SAFE_IMAGE_MIMES.has(headerMime)
              ? headerMime
              : attachment.fileType || rawBlob.type || "image/png";
            const imgBlob =
              rawBlob.type === imgMime
                ? rawBlob
                : new Blob([rawBlob], { type: imgMime });
            createdObjectUrl = URL.createObjectURL(imgBlob);
            setObjectUrl(createdObjectUrl);
          }
        })
        .catch((err) => {
          if (cancelled || err?.name === "AbortError") return;
          setError(err instanceof Error ? err.message : "Failed to load preview");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    } else if (initialKind === "image") {
      setObjectUrl(url);
    } else {
      setPreviewKind("unsupported");
    }

    return () => {
      cancelled = true;
      controller.abort();
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [attachment]);

  if (!mounted || !attachment) return null;

  const safeHref = isSafeUrl(attachment.url) ? attachment.url : "#";
  const sizeLabel = formatFileSize(attachment.fileSize);
  const metaParts = [sizeLabel, attachment.uploadedByName ? `Uploaded by ${attachment.uploadedByName}` : ""].filter(Boolean);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${attachment.name}`}
      className="fixed inset-0 z-[120] flex flex-col bg-black/85 backdrop-blur-md animate-in fade-in-0 duration-150"
      onClick={onClose}
    >
      {/* Top Bar */}
      <div
        className="flex items-center justify-between gap-3 border-b border-[#26211D] bg-[#0B0A09]/95 px-4 sm:px-6 py-3 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-zinc-100">
            {attachment.name}
          </h3>
          {metaParts.length > 0 && (
            <p className="truncate text-[11px] text-zinc-400">
              {metaParts.join(" • ")}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {previewKind === "image" && objectUrl && (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                className="rounded-lg p-2 text-zinc-300 hover:bg-[#1E1A17] hover:text-white transition cursor-pointer"
                title="Zoom out"
                aria-label="Zoom out"
              >
                <ZoomOut size={16} />
              </button>
              <span className="min-w-[44px] text-center text-[11px] font-mono tabular-nums text-zinc-300">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                className="rounded-lg p-2 text-zinc-300 hover:bg-[#1E1A17] hover:text-white transition cursor-pointer"
                title="Zoom in"
                aria-label="Zoom in"
              >
                <ZoomIn size={16} />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="rounded-lg p-2 text-zinc-300 hover:bg-[#1E1A17] hover:text-white transition cursor-pointer"
                title="Reset zoom"
                aria-label="Reset zoom"
              >
                <RotateCcw size={15} />
              </button>
            </>
          )}

          {safeHref !== "#" && (
            <a
              href={safeHref}
              download={attachment.name}
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#F97316]/40 bg-[#F97316]/15 px-3 py-1.5 text-xs font-semibold text-[#FDBA74] hover:bg-[#F97316]/25 transition"
              title="Download file"
            >
              <Download size={14} />
              <span className="hidden sm:inline">Download</span>
            </a>
          )}

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-zinc-300 hover:bg-[#1E1A17] hover:text-white transition cursor-pointer"
            title="Close preview (Esc)"
            aria-label="Close preview"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Preview Body */}
      <div
        className="flex-1 min-h-0 overflow-auto p-4 sm:p-6 flex items-center justify-center"
        onClick={onClose}
      >
        <div
          className="flex w-full h-full items-center justify-center"
          onClick={(e) => e.stopPropagation()}
        >
          {loading ? (
            <div className="flex flex-col items-center gap-3 text-zinc-300">
              <Loader2 size={28} className="animate-spin text-[#F97316]" />
              <span className="text-xs">Loading attachment preview...</span>
            </div>
          ) : error ? (
            <div className="max-w-sm rounded-2xl border border-[#26211D] bg-[#12100E] p-6 text-center space-y-3">
              <FileText size={28} className="mx-auto text-rose-400" />
              <p className="text-sm font-semibold text-zinc-100">Preview unavailable</p>
              <p className="text-xs text-zinc-400">{error}</p>
              {safeHref !== "#" && (
                <a
                  href={safeHref}
                  download={attachment.name}
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-semibold text-white hover:bg-[#EA580C] transition"
                >
                  <Download size={14} /> Download instead
                </a>
              )}
            </div>
          ) : previewKind === "image" && objectUrl ? (
            <div className="overflow-auto max-w-full max-h-full rounded-xl">
              <img
                src={objectUrl}
                alt={attachment.name}
                style={{
                  transform: `scale(${zoom})`,
                  transformOrigin: "center center",
                }}
                className="max-h-[82vh] max-w-[92vw] object-contain rounded-lg transition-transform duration-150 select-none"
              />
            </div>
          ) : previewKind === "pdf" && objectUrl ? (
            <iframe
              src={objectUrl}
              title={attachment.name}
              className="w-full h-full max-w-5xl rounded-xl border border-[#26211D] bg-white"
            />
          ) : previewKind === "text" && textContent !== null ? (
            <pre className="w-full max-w-4xl max-h-[82vh] overflow-auto rounded-xl border border-[#26211D] bg-[#12100E] p-5 text-xs leading-relaxed text-zinc-200 font-mono whitespace-pre-wrap break-words">
              {textContent}
            </pre>
          ) : (
            <div className="max-w-md rounded-2xl border border-[#26211D] bg-[#12100E] p-7 text-center space-y-3">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-[#F97316]/15 text-[#F97316]">
                <FileText size={24} />
              </div>
              <h4 className="text-sm font-semibold text-zinc-100 break-words">
                {attachment.name}
              </h4>
              <p className="text-xs text-zinc-400">
                In-app preview isn&apos;t available for this file type. You can download it to view on your device.
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                {safeHref !== "#" && (
                  <a
                    href={safeHref}
                    download={attachment.name}
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-semibold text-white hover:bg-[#EA580C] transition"
                  >
                    <Download size={14} /> Download file
                  </a>
                )}
                {safeHref.startsWith("http") && (
                  <a
                    href={safeHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#26211D] px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-[#1E1A17] transition"
                  >
                    <ExternalLink size={14} /> Open link
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
