"use client";

import React, { useState, useEffect, useRef, useId } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import {
  X,
  Send,
  Loader2,
  RotateCcw,
  User,
  CheckCircle2,
  ExternalLink,
  ChevronRight,
  Maximize2,
  Minimize2,
  Plus,
  History,
  Trash2,
  Clock,
  MessageSquare,
  Copy,
  Check,
  FolderGit2,
  ArrowUpRight,
  Layers,
  CheckSquare,
  Square,
  LayoutGrid,
  List,
  Search,
  ShieldAlert,
  Wrench,
  Download,
  Mic,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { VoiceControlOverlay } from "./VoiceControlOverlay";

function CopilotVisorIcon({
  size = 22,
  variant = "solid",
  blink = true,
  className,
}: {
  size?: number;
  variant?: "solid" | "mono";
  blink?: boolean;
  className?: string;
}) {
  const rawId = useId();
  const gradId = `copilot-visor-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const eyeClass = blink ? "reqly-visor-eye" : undefined;

  if (variant === "mono") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <rect x="7" y="12" width="34" height="24" rx="10" fill="#FFFFFF" />
        <rect x="12" y="18" width="24" height="11" rx="5.5" fill="#EA580C" />
        <rect className={eyeClass} x="16" y="21" width="5" height="5" rx="2.5" fill="#FFFFFF" />
        <rect className={eyeClass} x="27" y="21" width="5" height="5" rx="2.5" fill="#FFFFFF" />
        <path d="M18 36l-4 6 8-6" fill="#FFFFFF" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={gradId}
          x1="8"
          y1="10"
          x2="40"
          y2="40"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#FB923C" />
          <stop offset="1" stopColor="#EA580C" />
        </linearGradient>
      </defs>
      <line
        x1="24"
        y1="7"
        x2="24"
        y2="12"
        stroke="#FB923C"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="24" cy="6" r="2.8" fill="#FDE68A" />
      <rect x="7" y="12" width="34" height="24" rx="10" fill={`url(#${gradId})`} />
      <rect x="12" y="18" width="24" height="11" rx="5.5" fill="#0E0C0A" />
      <rect className={eyeClass} x="16" y="21" width="5" height="5" rx="2.5" fill="#FFF7ED" />
      <rect className={eyeClass} x="27" y="21" width="5" height="5" rx="2.5" fill="#FFF7ED" />
      <path d="M18 36l-4 6 8-6" fill={`url(#${gradId})`} />
    </svg>
  );
}

export interface AgentSource {
  entityType: string;
  entityId: string;
  similarity: number;
}

export interface AgentToolCall {
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
}

export interface AgentPendingAction {
  tool: string;
  args: Record<string, unknown>;
}

export interface ActionReceipt {
  type: "story_created" | "task_created" | "story_updated" | "stories_bulk_created";
  title: string;
  id?: string;
  projectId?: string;
  epicId?: string;
  details?: Record<string, any>;
  url?: string;
}

export interface CopilotMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  actionReceipts?: ActionReceipt[];
  sources?: AgentSource[];
  toolCalls?: AgentToolCall[];
  pendingActions?: AgentPendingAction[];
  originalPrompt?: string;
  timestamp: string;
}

export interface RecordedConversation {
  id: string;
  title: string;
  project_id?: string | null;
  created_at: string;
  updated_at: string;
}

const SAFE_BOT_IMAGE_RE =
  /^\/api\/bot\/images\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/i;

const CHART_COLORS = ["#F97316", "#FB923C", "#F59E0B", "#10B981", "#38BDF8", "#A78BFA", "#F43F5E"];

interface CopilotChartSpec {
  type: "bar" | "hbar" | "donut" | "sparkline";
  title?: string;
  unit?: string;
  items: Array<{ label: string; value: number }>;
}

function parseChartSpec(raw: string): CopilotChartSpec | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.items)) return null;
    const rawType = typeof parsed.type === "string" ? parsed.type.toLowerCase() : "hbar";
    const type: CopilotChartSpec["type"] =
      rawType === "bar" || rawType === "hbar" || rawType === "donut" || rawType === "sparkline"
        ? rawType
        : "hbar";
    const items = parsed.items
      .slice(0, 20)
      .map((item) => {
        if (!item || typeof item !== "object") return null;
        const rec = item as Record<string, unknown>;
        const label = typeof rec.label === "string" ? rec.label.trim().slice(0, 48) : "";
        const value = Number(rec.value);
        if (!label || !Number.isFinite(value) || value < 0) return null;
        return { label, value };
      })
      .filter((x): x is { label: string; value: number } => x !== null);
    if (items.length === 0) return null;
    return {
      type,
      title: typeof parsed.title === "string" ? parsed.title.trim().slice(0, 80) : undefined,
      unit: typeof parsed.unit === "string" ? parsed.unit.trim().slice(0, 16) : undefined,
      items,
    };
  } catch {
    return null;
  }
}

function CopilotChartCard({ spec }: { spec: CopilotChartSpec }) {
  const total = spec.items.reduce((sum, item) => sum + item.value, 0);
  const maxVal = Math.max(...spec.items.map((item) => item.value), 1);
  const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

  return (
    <div className="my-2.5 rounded-2xl border border-[#2B231D] bg-[#0D0A08]/90 p-3.5 sm:p-4 space-y-3">
      {(spec.title || spec.unit) && (
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-white">{spec.title || "Chart"}</p>
          {spec.unit && (
            <span className="rounded-full bg-orange-500/12 border border-orange-500/25 px-2 py-0.5 text-[10px] font-mono text-[#FB923C]">
              {spec.unit}
            </span>
          )}
        </div>
      )}

      {spec.type === "donut" ? (
        <div className="flex flex-col sm:flex-row items-center gap-4">
          <div className="relative h-28 w-28 shrink-0">
            <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-label={spec.title || "Donut chart"}>
              <circle cx="50" cy="50" r="38" fill="none" stroke="#26211D" strokeWidth="14" />
              {(() => {
                const circumference = 2 * Math.PI * 38;
                let offset = 0;
                const safeTotal = total > 0 ? total : 1;
                return spec.items.map((item, idx) => {
                  const len = (item.value / safeTotal) * circumference;
                  const seg = (
                    <circle
                      key={`${item.label}-${idx}`}
                      cx="50"
                      cy="50"
                      r="38"
                      fill="none"
                      stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                      strokeWidth="14"
                      strokeDasharray={`${len} ${circumference - len}`}
                      strokeDashoffset={-offset}
                    />
                  );
                  offset += len;
                  return seg;
                });
              })()}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-sm font-bold text-white tabular-nums">{fmt(total)}</span>
              {spec.unit && <span className="text-[9px] text-zinc-400 uppercase">{spec.unit}</span>}
            </div>
          </div>
          <div className="flex-1 w-full space-y-1.5 min-w-0">
            {spec.items.map((item, idx) => {
              const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
              return (
                <div key={`${item.label}-${idx}`} className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                    />
                    <span className="text-zinc-300 truncate">{item.label}</span>
                  </div>
                  <span className="font-mono text-[11px] text-white tabular-nums shrink-0">
                    {fmt(item.value)} <span className="text-zinc-500">({pct}%)</span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : spec.type === "sparkline" && spec.items.length >= 2 ? (
        <div className="space-y-2">
          <svg viewBox="0 0 320 96" className="w-full h-24 overflow-visible" aria-label={spec.title || "Trend chart"}>
            <defs>
              <linearGradient id="copilotSparkFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#F97316" stopOpacity="0.38" />
                <stop offset="100%" stopColor="#F97316" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {(() => {
              const w = 300;
              const h = 72;
              const padX = 10;
              const padY = 12;
              const pts = spec.items.map((item, idx) => {
                const x = padX + (idx / (spec.items.length - 1)) * w;
                const y = padY + h - (item.value / maxVal) * h;
                return { x, y, ...item };
              });
              const linePath = pts.map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
              const areaPath = `${linePath} L${pts[pts.length - 1].x},${padY + h} L${pts[0].x},${padY + h} Z`;
              return (
                <>
                  <path d={areaPath} fill="url(#copilotSparkFill)" />
                  <path d={linePath} fill="none" stroke="#FB923C" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                  {pts.map((p, idx) => (
                    <circle key={`${p.label}-${idx}`} cx={p.x} cy={p.y} r="3.5" fill="#FDE68A" stroke="#0D0A08" strokeWidth="1.5" />
                  ))}
                </>
              );
            })()}
          </svg>
          <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-zinc-400">
            <span className="truncate">{spec.items[0].label}: {fmt(spec.items[0].value)}</span>
            <span className="truncate">{spec.items[spec.items.length - 1].label}: {fmt(spec.items[spec.items.length - 1].value)}</span>
          </div>
        </div>
      ) : spec.type === "bar" ? (
        <div className="flex items-end gap-2 h-36 pt-4 overflow-x-auto">
          {spec.items.map((item, idx) => {
            const pct = Math.max(4, Math.round((item.value / maxVal) * 100));
            return (
              <div key={`${item.label}-${idx}`} className="flex-1 min-w-[44px] h-full flex flex-col items-center justify-end gap-1.5">
                <span className="text-[10px] font-mono text-zinc-200 tabular-nums">{fmt(item.value)}</span>
                <div className="w-full max-w-[38px] rounded-t-lg transition-all" style={{ height: `${pct}%`, backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }} />
                <span className="text-[10px] text-zinc-400 truncate max-w-[68px] text-center">{item.label}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2">
          {spec.items.map((item, idx) => {
            const pct = Math.max(3, Math.round((item.value / maxVal) * 100));
            return (
              <div key={`${item.label}-${idx}`} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-zinc-300 truncate">{item.label}</span>
                  <span className="font-mono text-[11px] text-white tabular-nums shrink-0">{fmt(item.value)}</span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#26211D] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${pct}%`, backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function CopilotFlowCard({ raw }: { raw: string }) {
  const steps = raw
    .split(/\s*(?:->|→|\n)\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 12);
  if (steps.length === 0) return null;

  return (
    <div className="my-2.5 rounded-2xl border border-[#2B231D] bg-[#0D0A08]/90 p-3.5 overflow-x-auto">
      <div className="flex flex-wrap items-center gap-2">
        {steps.map((step, idx) => (
          <React.Fragment key={`${step}-${idx}`}>
            <div className="rounded-xl border border-[#F97316]/35 bg-[#161210] px-3 py-1.5 text-xs font-medium text-stone-100 shadow-sm">
              {step}
            </div>
            {idx < steps.length - 1 && (
              <span className="text-[#FB923C] font-mono text-xs select-none" aria-hidden="true">
                →
              </span>
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

function CopilotImageCard({ src, alt }: { src: string; alt: string }) {
  const [zoomed, setZoomed] = useState(false);

  if (!SAFE_BOT_IMAGE_RE.test(src)) {
    return null;
  }

  return (
    <>
      <div className="my-2.5 overflow-hidden rounded-2xl border border-[#2B231D] bg-[#0D0A08]/90 shadow-lg max-w-sm">
        <button
          type="button"
          onClick={() => setZoomed(true)}
          className="block w-full cursor-zoom-in focus:outline-none"
          title="Click to enlarge"
        >
          <img
            src={src}
            alt={alt || "Generated image"}
            loading="lazy"
            className="w-full h-auto max-h-80 object-cover"
          />
        </button>
        <div className="flex items-center justify-between gap-2 border-t border-[#26211D] px-3 py-2 text-[11px]">
          <span className="truncate text-zinc-300">{alt || "Generated image"}</span>
          <a
            href={src}
            download
            className="inline-flex items-center gap-1 rounded-full bg-orange-500/15 border border-orange-500/30 px-2 py-0.5 text-[10px] font-medium text-[#FB923C] hover:bg-orange-500/25 shrink-0 transition"
          >
            <Download size={11} />
            <span>Save</span>
          </a>
        </div>
      </div>

      {zoomed && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/85 backdrop-blur-md p-4 cursor-zoom-out"
          onClick={() => setZoomed(false)}
          role="dialog"
          aria-modal="true"
          aria-label={alt || "Image preview"}
        >
          <img
            src={src}
            alt={alt || "Generated image"}
            className="max-h-[88vh] max-w-[92vw] rounded-2xl border border-white/15 shadow-2xl object-contain"
          />
        </div>
      )}
    </>
  );
}

function renderInlineMarkdown(text: string, onLinkClick?: () => void): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex = /(\[.*?\]\(.*?\)|\*\*.*?\*\*|\*[^*\n]+\*|`.*?`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("[") && token.includes("](") && token.endsWith(")")) {
      const linkMatch = token.match(/^\[(.*?)\]\((.*?)\)$/);
      if (linkMatch) {
        const linkText = linkMatch[1];
        const linkUrl = linkMatch[2].trim();
        const isSafeUrl = /^(\/(?!\/)|https?:\/\/)/i.test(linkUrl);
        if (isSafeUrl) {
          tokens.push(
            <Link
              key={match.index}
              href={linkUrl}
              onClick={onLinkClick}
              className="text-[#FB923C] hover:text-[#F3E5C8] underline font-medium inline-flex items-center gap-0.5"
            >
              {linkText}
            </Link>
          );
        } else {
          tokens.push(linkText);
        }
      } else {
        tokens.push(token);
      }
    } else if (token.startsWith("**") && token.endsWith("**")) {
      tokens.push(
        <strong key={match.index} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      tokens.push(
        <em key={match.index} className="italic text-zinc-300">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      tokens.push(
        <code
          key={match.index}
          className="rounded bg-[#0E0C0A]/90 px-1.5 py-0.5 font-mono text-[11px] text-[#FB923C] border border-[#332B25]/60"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }

  return tokens;
}

function CodeBlockSnippet({ code, language }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    toast.success("Code copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="my-2.5 overflow-hidden rounded-xl border border-[#26211D] bg-[#080706] shadow-inner text-xs">
      <div className="flex items-center justify-between border-b border-[#26211D]/80 bg-[#14110F] px-3 py-1.5 text-[11px] text-zinc-400 font-mono">
        <span>{language || "code"}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-[#1A1614] hover:text-white transition"
          title="Copy code"
        >
          {copied ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3 text-zinc-200 font-mono leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function SmartVisualTable({
  headers,
  rows,
  onLinkClick,
}: {
  headers: string[];
  rows: string[][];
  onLinkClick?: () => void;
}) {
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyId = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    toast.success("ID copied to clipboard");
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Detect if this table represents workspace projects
  const isProjectTable =
    headers.some((h) => /project/i.test(h)) &&
    (headers.some((h) => /id/i.test(h)) ||
      rows.some((r) => r.some((c) => /[0-9a-f]{8}-[0-9a-f]{4}/i.test(c))));

  if (isProjectTable) {
    const projNameIdx = headers.findIndex((h) => /project.*name|project/i.test(h));
    const descIdx = headers.findIndex((h) => /desc/i.test(h));
    const idIdx = headers.findIndex((h) => /id/i.test(h));
    const updatedIdx = headers.findIndex((h) => /update|date|time/i.test(h));

    const projects = rows.map((row) => {
      const rawName = projNameIdx >= 0 ? row[projNameIdx] : row[0] || "Project";
      const cleanName = rawName
        .replace(/^\*\*|\*\*$/g, "")
        .replace(/^\[(.*?)\]\(.*?\)$/, "$1")
        .trim();

      // Extract ID from ID column or markdown link
      let rawId = idIdx >= 0 ? row[idIdx] : "";
      rawId = rawId.replace(/^`|`$/g, "").trim();
      if (!rawId || rawId === "—") {
        const linkMatch = rawName.match(/\/project\/([a-zA-Z0-9-]+)/);
        if (linkMatch) rawId = linkMatch[1];
      }

      const rawDesc = descIdx >= 0 ? row[descIdx] : "";
      const cleanDesc = rawDesc === "—" || rawDesc === "-" ? "" : rawDesc.trim();

      const rawUpdated = updatedIdx >= 0 ? row[updatedIdx] : "";
      const cleanUpdated = rawUpdated === "—" || rawUpdated === "-" ? "" : rawUpdated.trim();

      return {
        name: cleanName,
        id: rawId,
        description: cleanDesc,
        lastUpdated: cleanUpdated,
      };
    });

    return (
      <div className="my-3 space-y-2.5">
        {/* Header Bar with View Switcher */}
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
            <FolderGit2 size={15} className="text-[#FB923C]" />
            <span>Workspace Projects</span>
            <span className="rounded-full bg-[#F97316]/20 text-[#FB923C] px-1.5 py-0.2 text-[10px] font-bold border border-[#F97316]/30">
              {projects.length}
            </span>
          </div>

          <div className="flex items-center rounded-lg bg-[#0E0C0A] border border-[#26211D] p-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`flex items-center gap-1 px-2 py-0.5 rounded-md transition cursor-pointer ${viewMode === "cards"
                  ? "bg-[#F97316] text-white font-semibold shadow-xs"
                  : "text-zinc-400 hover:text-white"
                }`}
              title="Cards View"
            >
              <LayoutGrid size={11} />
              <span>Cards</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`flex items-center gap-1 px-2 py-0.5 rounded-md transition cursor-pointer ${viewMode === "table"
                  ? "bg-[#F97316] text-white font-semibold shadow-xs"
                  : "text-zinc-400 hover:text-white"
                }`}
              title="Table View"
            >
              <List size={11} />
              <span>Table</span>
            </button>
          </div>
        </div>

        {/* View Mode: Interactive Project Cards */}
        {viewMode === "cards" ? (
          <div className="grid grid-cols-1 gap-2">
            {projects.map((proj, pIdx) => {
              const shortId = proj.id ? proj.id.slice(0, 8) : "";
              const projectUrl = proj.id ? `/project/${proj.id}` : "#";

              return (
                <div
                  key={pIdx}
                  className="group relative flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl border border-[#26211D]/90 bg-gradient-to-br from-[#14110F] to-[#0B0907] hover:border-[#F97316]/50 hover:bg-[#1C1714] transition-all duration-200 shadow-sm"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="h-8 w-8 rounded-lg bg-[#F97316]/15 border border-[#F97316]/30 flex items-center justify-center text-[#FB923C] shrink-0 mt-0.5 group-hover:scale-105 transition-transform">
                      <FolderGit2 size={16} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h5 className="font-semibold text-white text-xs sm:text-sm tracking-tight truncate group-hover:text-[#F3E5C8] transition-colors">
                          {proj.name}
                        </h5>
                        {shortId && (
                          <button
                            type="button"
                            onClick={(e) => handleCopyId(e, proj.id)}
                            className="inline-flex items-center gap-1 font-mono text-[10px] text-zinc-400 bg-[#0E0C0A]/90 hover:text-[#FB923C] px-1.5 py-0.5 rounded border border-[#26211D] transition cursor-pointer"
                            title={`Click to copy full ID: ${proj.id}`}
                          >
                            <span>#{shortId}</span>
                            {copiedId === proj.id ? (
                              <Check size={10} className="text-emerald-400" />
                            ) : (
                              <Copy size={10} />
                            )}
                          </button>
                        )}
                      </div>

                      {proj.description ? (
                        <p className="text-[11px] text-zinc-400 line-clamp-2 mt-0.5 leading-relaxed">
                          {proj.description}
                        </p>
                      ) : (
                        <p className="text-[11px] text-zinc-500 italic mt-0.5">
                          No description provided
                        </p>
                      )}

                      {proj.lastUpdated && (
                        <span className="text-[10px] text-zinc-500 font-mono mt-1 block">
                          Updated {proj.lastUpdated}
                        </span>
                      )}
                    </div>
                  </div>

                  {proj.id && (
                    <Link
                      href={projectUrl}
                      onClick={onLinkClick}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#F97316]/20 hover:bg-[#F97316] text-[#F3E5C8] hover:text-white border border-[#F97316]/40 px-3 py-1.5 text-xs font-semibold transition shrink-0 active:scale-95 shadow-xs self-end sm:self-center cursor-pointer"
                    >
                      <span>Open Project</span>
                      <ArrowUpRight size={13} />
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          /* View Mode: Modern Glassmorphic Table */
          <div className="overflow-x-auto rounded-xl border border-[#26211D] bg-[#0E0C0A]/90 shadow-inner">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-[#F97316]/20 bg-[#1A1614]">
                  <th className="px-3 py-2 font-semibold text-[#FB923C]">Project</th>
                  <th className="px-3 py-2 font-semibold text-zinc-300">Description</th>
                  <th className="px-3 py-2 font-semibold text-zinc-300">ID</th>
                  <th className="px-3 py-2 font-semibold text-zinc-300 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#26211D]/60">
                {projects.map((proj, pIdx) => (
                  <tr key={pIdx} className="hover:bg-[#1A1614]/30 transition-colors">
                    <td className="px-3 py-2 font-semibold text-white truncate max-w-[140px]">
                      {proj.name}
                    </td>
                    <td className="px-3 py-2 text-zinc-400 truncate max-w-[160px]">
                      {proj.description || "—"}
                    </td>
                    <td className="px-3 py-2 font-mono text-[10px] text-zinc-400">
                      {proj.id ? (
                        <button
                          type="button"
                          onClick={(e) => handleCopyId(e, proj.id)}
                          className="hover:text-[#FB923C] underline inline-flex items-center gap-1 cursor-pointer"
                          title="Copy UUID"
                        >
                          #{proj.id.slice(0, 8)}
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {proj.id && (
                        <Link
                          href={`/project/${proj.id}`}
                          onClick={onLinkClick}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FB923C] hover:text-[#F3E5C8]"
                        >
                          <span>Open</span>
                          <ArrowUpRight size={12} />
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  // General Table — defaults to crisp zero-overflow Cards when 4+ columns, with Cards/Table toggle
  const isWideTable = headers.length >= 4;
  const renderCellBadge = (cell: string) => {
    const clean = cell.replace(/^\*+|\*+$/g, "").trim();
    const lower = clean.toLowerCase();
    if (lower === "urgent" || lower === "high" || lower === "blocked") {
      return (
        <span className="rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 px-2 py-0.5 text-[10px] font-semibold">
          {clean}
        </span>
      );
    }
    if (
      lower === "medium" ||
      lower === "in_progress" ||
      lower === "in progress" ||
      lower === "active" ||
      lower === "pending"
    ) {
      return (
        <span className="rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 text-[10px] font-semibold">
          {clean}
        </span>
      );
    }
    if (lower === "done" || lower === "completed" || lower === "reimbursed") {
      return (
        <span className="rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-semibold">
          {clean}
        </span>
      );
    }
    if (lower === "low" || lower === "todo" || lower === "draft" || lower === "new") {
      return (
        <span className="rounded-full bg-[#1A1614] text-zinc-300 border border-[#332B25] px-2 py-0.5 text-[10px] font-medium">
          {clean}
        </span>
      );
    }
    return null;
  };

  const renderRichCell = (cell: string) => {
    const uuidMatch = cell.match(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
    );
    if (uuidMatch) {
      const uuid = uuidMatch[0];
      return (
        <button
          type="button"
          onClick={(e) => handleCopyId(e, uuid)}
          className="font-mono text-[10px] text-zinc-400 hover:text-[#FB923C] bg-[#0E0C0A] px-1.5 py-0.5 rounded border border-[#26211D] inline-flex items-center gap-1 cursor-pointer"
          title={`Click to copy: ${uuid}`}
        >
          <span>#{uuid.slice(0, 8)}</span>
          <Copy size={10} />
        </button>
      );
    }
    return renderCellBadge(cell) || renderInlineMarkdown(cell, onLinkClick);
  };

  // Detect semantic columns for clean card layout (avoid matching metric headers like "Story Completion")
  const codeIdx = headers.findIndex((h) => /\b(code|id)\b/i.test(h));
  const titleIdx = headers.findIndex(
    (h, idx) =>
      idx !== codeIdx &&
      !/(completion|%|percent|count|total|hours|time|logged|status|priority|bugs?|stale)/i.test(h) &&
      /\b(project|title|name|task|story|bug|expense|item|subject|meeting)\b/i.test(h)
  );
  const effectiveTitleIdx =
    titleIdx >= 0 ? titleIdx : headers.findIndex((_, idx) => idx !== codeIdx);
  const metricIdx = headers.findIndex(
    (h, idx) =>
      idx !== codeIdx &&
      idx !== effectiveTitleIdx &&
      /(completion|%|logged|elapsed|duration|time|amount|total|spend|cost|hours)/i.test(h)
  );
  const effectiveViewMode = isWideTable ? viewMode : "table";

  return (
    <div className="my-3 space-y-2">
      {isWideTable && (
        <div className="flex items-center justify-between gap-2 text-[11px] px-0.5">
          <span className="font-medium text-zinc-400 tabular-nums">
            {rows.length} {rows.length === 1 ? "item" : "items"}
          </span>
          <div className="flex items-center gap-1 bg-[#0E0C0A]/80 border border-[#26211D] rounded-lg p-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`flex items-center gap-1 px-2 py-0.5 rounded-md transition cursor-pointer ${
                viewMode === "cards"
                  ? "bg-[#F97316] text-white font-semibold"
                  : "text-zinc-400 hover:text-white"
              }`}
              title="Card View"
            >
              <LayoutGrid size={11} />
              <span>Cards</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`flex items-center gap-1 px-2 py-0.5 rounded-md transition cursor-pointer ${
                viewMode === "table"
                  ? "bg-[#F97316] text-white font-semibold"
                  : "text-zinc-400 hover:text-white"
              }`}
              title="Table View"
            >
              <List size={11} />
              <span>Table</span>
            </button>
          </div>
        </div>
      )}

      {effectiveViewMode === "cards" ? (
        <div className="space-y-1.5">
          {rows.map((row, rIdx) => {
            const codeVal = codeIdx >= 0 ? row[codeIdx] ?? "" : "";
            const titleVal = effectiveTitleIdx >= 0 ? row[effectiveTitleIdx] ?? "" : "";
            const metricVal = metricIdx >= 0 ? row[metricIdx] ?? "" : "";
            const metaEntries = headers
              .map((h, idx) => ({ label: h, value: row[idx] ?? "", idx }))
              .filter(
                (e) =>
                  e.idx !== codeIdx &&
                  e.idx !== effectiveTitleIdx &&
                  e.idx !== metricIdx &&
                  e.value.trim() !== ""
              );

            return (
              <div
                key={rIdx}
                className="rounded-xl border border-[#26211D]/90 bg-gradient-to-br from-[#14110F] to-[#0B0907] hover:border-[#F97316]/45 px-3 py-2.5 space-y-2 transition-colors"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    {codeVal && (
                      <div className="inline-flex items-center rounded border border-[#332B25]/70 bg-[#0E0C0A]/90 px-1.5 py-0 font-mono text-[10px] font-semibold text-[#FB923C]">
                        {renderRichCell(codeVal)}
                      </div>
                    )}
                    <div className="text-xs font-semibold text-white leading-snug break-words">
                      {renderInlineMarkdown(titleVal, onLinkClick)}
                    </div>
                  </div>
                  {metricVal && (
                    <div className="shrink-0 rounded-lg border border-[#332B25]/70 bg-[#0E0C0A]/80 px-2 py-1 font-mono text-[11px] font-semibold tabular-nums text-zinc-100 whitespace-nowrap">
                      {renderInlineMarkdown(metricVal, onLinkClick)}
                    </div>
                  )}
                </div>

                {metaEntries.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 border-t border-[#26211D]/70 pt-2 text-[11px]">
                    {metaEntries.map((entry) => (
                      <div key={entry.idx} className="inline-flex items-center gap-1 min-w-0">
                        <span className="text-[10px] text-zinc-500 uppercase tracking-wide shrink-0">
                          {entry.label.replace(/\(s\)/i, "")}:
                        </span>
                        <span className="text-zinc-200 truncate max-w-[180px]">
                          {renderRichCell(entry.value)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#26211D] bg-[#0E0C0A]/90 shadow-inner">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-[#F97316]/20 bg-[#1A1614]">
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="px-3 py-2 font-semibold text-[#FB923C] whitespace-nowrap">
                    {renderInlineMarkdown(h, onLinkClick)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#26211D]/60">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-[#1A1614]/30 transition-colors">
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 text-zinc-300">
                      {renderRichCell(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function FormattedMessageContent({
  content,
  onLinkClick,
}: {
  content: string;
  onLinkClick?: () => void;
}) {
  const lines = content.split("\n");
  const elements: React.ReactNode[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // 1. Detect Fenced Code Blocks: ```lang ... ```
    if (line.trim().startsWith("```")) {
      const lang = line.trim().slice(3).trim();
      const lowerLang = lang.toLowerCase();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing ```
      const rawBlock = codeLines.join("\n");
      if (lowerLang === "chart") {
        const spec = parseChartSpec(rawBlock);
        if (spec) {
          elements.push(<CopilotChartCard key={`chart-${i}`} spec={spec} />);
          continue;
        }
      }
      if (lowerLang === "flow") {
        elements.push(<CopilotFlowCard key={`flow-${i}`} raw={rawBlock} />);
        continue;
      }
      elements.push(
        <CodeBlockSnippet
          key={`code-${i}`}
          code={rawBlock}
          language={lang}
        />
      );
      continue;
    }

    // 1b. Detect Standalone Safe Markdown Images: ![alt](/api/bot/images/...)
    const imgMatch = line.trim().match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
    if (imgMatch && SAFE_BOT_IMAGE_RE.test(imgMatch[2].trim())) {
      elements.push(
        <CopilotImageCard
          key={`img-${i}`}
          alt={imgMatch[1]}
          src={imgMatch[2].trim()}
        />
      );
      i++;
      continue;
    }

    // 2. Detect Tables: line starts with '|' and next line has dashes '| :---'
    if (
      line.trim().startsWith("|") &&
      i + 1 < lines.length &&
      lines[i + 1].trim().startsWith("|") &&
      lines[i + 1].includes("---")
    ) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        tableLines.push(lines[i].trim());
        i++;
      }

      if (tableLines.length >= 2) {
        const headerRow = tableLines[0]
          .split("|")
          .slice(1, -1)
          .map((s) => s.trim());
        const dataRows = tableLines
          .slice(2)
          .map((row) => row.split("|").slice(1, -1).map((s) => s.trim()));

        elements.push(
          <SmartVisualTable
            key={`table-${i}`}
            headers={headerRow}
            rows={dataRows}
            onLinkClick={onLinkClick}
          />
        );
        continue;
      }
    }

    // 3. Detect KPI / Metric Sentences (e.g., "You have **10** projects, **45** stories, and **12** open tasks")
    const kpiMatch = line.match(
      /(\d+)\s*(?:\*\*)?\s*projects?,?\s*(\d+)\s*(?:\*\*)?\s*stories?,?\s*(?:and)?\s*(\d+)\s*(?:\*\*)?\s*open tasks?/i
    );
    if (kpiMatch) {
      const [_, pCount, sCount, tCount] = kpiMatch;
      elements.push(
        <div key={`kpi-${i}`} className="grid grid-cols-1 sm:grid-cols-3 gap-2 my-2.5">
          <div className="p-2.5 rounded-xl bg-gradient-to-br from-[#1E1916] to-[#12100E] border border-[#F97316]/30 flex items-center gap-2.5 shadow-sm">
            <div className="h-8 w-8 rounded-lg bg-[#F97316]/20 text-[#FB923C] flex items-center justify-center shrink-0">
              <FolderGit2 size={16} />
            </div>
            <div>
              <p className="text-[10px] text-zinc-400 font-semibold uppercase tracking-wider">
                Projects
              </p>
              <p className="text-sm font-bold text-white font-mono">{pCount}</p>
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-gradient-to-br from-[#1E1916] to-[#12100E] border border-[#F97316]/30 flex items-center gap-2.5 shadow-sm">
            <div className="h-8 w-8 rounded-lg bg-[#F97316]/20 text-[#FB923C] flex items-center justify-center shrink-0">
              <Layers size={16} />
            </div>
            <div>
              <p className="text-[10px] text-zinc-400 font-semibold uppercase tracking-wider">
                Stories
              </p>
              <p className="text-sm font-bold text-white font-mono">{sCount}</p>
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-gradient-to-br from-[#1E1916] to-[#12100E] border border-[#F97316]/30 flex items-center gap-2.5 shadow-sm">
            <div className="h-8 w-8 rounded-lg bg-[#F97316]/20 text-[#FB923C] flex items-center justify-center shrink-0">
              <CheckCircle2 size={16} />
            </div>
            <div>
              <p className="text-[10px] text-zinc-400 font-semibold uppercase tracking-wider">
                Open Tasks
              </p>
              <p className="text-sm font-bold text-white font-mono">{tCount}</p>
            </div>
          </div>
        </div>
      );
      i++;
      continue;
    }

    // 4. Headings
    if (line.startsWith("### ")) {
      elements.push(
        <h4
          key={`h4-${i}`}
          className="text-sm font-bold text-white mt-2.5 mb-1 flex items-center gap-1.5"
        >
          {renderInlineMarkdown(line.slice(4), onLinkClick)}
        </h4>
      );
      i++;
      continue;
    }
    if (line.startsWith("#### ")) {
      elements.push(
        <h5
          key={`h5-${i}`}
          className="text-xs font-bold text-[#FB923C] mt-2 mb-1 uppercase tracking-wider"
        >
          {renderInlineMarkdown(line.slice(5), onLinkClick)}
        </h5>
      );
      i++;
      continue;
    }
    if (line.startsWith("## ") || line.startsWith("# ")) {
      elements.push(
        <h3
          key={`h3-${i}`}
          className="text-sm font-extrabold text-white mt-3 mb-1.5"
        >
          {renderInlineMarkdown(line.replace(/^#+\s*/, ""), onLinkClick)}
        </h3>
      );
      i++;
      continue;
    }

    // 5. Checklists: - [ ] or - [x]
    if (/^\s*[-*]\s+\[([ xX])\]\s+/.test(line)) {
      const isChecked = /^\s*[-*]\s+\[[xX]\]\s+/.test(line);
      const text = line.replace(/^\s*[-*]\s+\[[ xX]\]\s+/, "");
      elements.push(
        <div key={`chk-${i}`} className="flex items-start gap-2 my-1 pl-1">
          {isChecked ? (
            <CheckSquare size={14} className="text-emerald-400 mt-0.5 shrink-0" />
          ) : (
            <Square size={14} className="text-zinc-500 mt-0.5 shrink-0" />
          )}
          <div
            className={`text-xs sm:text-sm leading-relaxed ${isChecked ? "text-zinc-400 line-through" : "text-zinc-200"
              }`}
          >
            {renderInlineMarkdown(text, onLinkClick)}
          </div>
        </div>
      );
      i++;
      continue;
    }

    // 6. Unordered list: - or *
    if (/^\s*[-*]\s+/.test(line)) {
      const bulletText = line.replace(/^\s*[-*]\s+/, "");
      elements.push(
        <div key={`li-${i}`} className="flex items-start gap-2 my-1 pl-1">
          <span className="text-[#FB923C] text-xs leading-5 shrink-0">•</span>
          <div className="leading-relaxed text-zinc-300 text-xs sm:text-sm">
            {renderInlineMarkdown(bulletText, onLinkClick)}
          </div>
        </div>
      );
      i++;
      continue;
    }

    // 7. Blockquote: > ...
    if (line.trim().startsWith(">")) {
      const quoteText = line.trim().replace(/^>\s*/, "");
      elements.push(
        <div
          key={`quote-${i}`}
          className="my-2 rounded-r-xl border-l-2 border-[#F97316] bg-[#F97316]/5 p-2.5 text-xs text-zinc-300 italic"
        >
          {renderInlineMarkdown(quoteText, onLinkClick)}
        </div>
      );
      i++;
      continue;
    }

    // 8. Empty line spacer
    if (!line.trim()) {
      elements.push(<div key={`sp-${i}`} className="h-1.5" />);
      i++;
      continue;
    }

    // 9. Standard paragraph line
    elements.push(
      <p
        key={`p-${i}`}
        className="leading-relaxed text-zinc-300 text-xs sm:text-sm my-0.5"
      >
        {renderInlineMarkdown(line, onLinkClick)}
      </p>
    );
    i++;
  }

  return <div className="space-y-0.5">{elements}</div>;
}

function AssistantMessageBubble({
  message,
  onLinkClick,
  onConfirmAction,
  onDismissAction,
  loading,
}: {
  message: CopilotMessage;
  onLinkClick?: () => void;
  onConfirmAction?: (message: CopilotMessage) => void;
  onDismissAction?: (messageId: string) => void;
  loading?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [showMeta, setShowMeta] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(message.content);
    setCopied(true);
    toast.success("Response copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  };

  const toolCount = message.toolCalls?.length ?? 0;
  const sourceCount = message.sources?.length ?? 0;
  const hasMeta = toolCount > 0 || sourceCount > 0;

  return (
    <div className="reqly-agent-response group/resp space-y-2.5 pt-0.5 text-stone-200">
      {/* Compact collapsible activity chip (GPT / Gemini style) */}
      {hasMeta && (
        <div>
          <button
            type="button"
            onClick={() => setShowMeta((prev) => !prev)}
            className="reqly-meta-toggle inline-flex items-center gap-1.5 rounded-full border border-[#2B231D] bg-[#161210] px-2.5 py-1 text-[11px] font-medium text-stone-400 hover:text-stone-200 hover:border-orange-500/35 transition cursor-pointer"
          >
            <Wrench size={11} className="text-orange-400/90" />
            <span>
              {[
                toolCount > 0 ? `Used ${toolCount} tool${toolCount === 1 ? "" : "s"}` : "",
                sourceCount > 0 ? `${sourceCount} source${sourceCount === 1 ? "" : "s"}` : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <ChevronRight
              size={12}
              className={`transition-transform duration-150 ${showMeta ? "rotate-90" : ""}`}
            />
          </button>

          {showMeta && (
            <div className="mt-2 space-y-2 rounded-xl border border-[#26201B] bg-[#14100D] p-2.5">
              {message.toolCalls && message.toolCalls.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {message.toolCalls.map((tc, idx) => (
                    <span
                      key={`${tc.tool}-${idx}`}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-mono ${
                        tc.ok
                          ? "border-emerald-500/25 bg-emerald-950/25 text-emerald-300"
                          : "border-rose-500/25 bg-rose-950/25 text-rose-300"
                      }`}
                    >
                      <Wrench size={10} />
                      <span>{tc.tool}</span>
                    </span>
                  ))}
                </div>
              )}

              {message.sources && message.sources.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-stone-500 mr-0.5">
                    <Search size={10} />
                    Sources
                  </span>
                  {message.sources.slice(0, 5).map((src, idx) => (
                    <span
                      key={`${src.entityType}-${src.entityId}-${idx}`}
                      className="inline-flex items-center gap-1 rounded-md border border-[#2C241E] bg-[#181310] px-1.5 py-0.5 text-[10px] text-stone-300"
                    >
                      <span className="capitalize text-orange-300">
                        {src.entityType.replace("_", " ")}
                      </span>
                      <span className="font-mono text-stone-500">
                        {Math.round(Math.max(0, Math.min(1, src.similarity)) * 100)}%
                      </span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Open-canvas response body (no nested card border, generous reading rhythm) */}
      <div className="text-[13px] sm:text-sm leading-[1.68] tracking-[-0.005em]">
        <FormattedMessageContent
          content={message.content}
          onLinkClick={onLinkClick}
        />
      </div>

      {/* Human-in-the-loop Confirmation Card for Write Actions */}
      {message.pendingActions && message.pendingActions.length > 0 && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 p-3 space-y-2.5">
          <div className="flex items-start gap-2 text-amber-200">
            <ShieldAlert size={15} className="shrink-0 mt-0.5 text-amber-400" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-amber-100">
                Quick check before I update your workspace
              </p>
              <ul className="mt-1 space-y-1 text-[11px] text-amber-200/85">
                {message.pendingActions.map((act, idx) => {
                  const labels: Record<string, string> = {
                    create_project: "Create project",
                    add_project_member: "Add project member",
                    remove_project_member: "Remove project member",
                    delete_project: "Delete project",
                    create_epic: "Create module",
                    create_story: "Create story",
                    update_story: "Update story",
                    add_acceptance_criteria: "Add acceptance criteria",
                  };
                  const label = labels[act.tool] ?? act.tool.replace(/_/g, " ");
                  return (
                    <li key={`${act.tool}-${idx}`} className="truncate">
                      • {label}
                      {typeof act.args?.title === "string" ? `: “${act.args.title}”` : ""}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => onConfirmAction?.(message)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] px-3 py-1.5 text-[11px] font-semibold text-white transition active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <Check size={12} />
              <span>Confirm & Execute</span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => onDismissAction?.(message.id)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#332A23] bg-[#181411] hover:bg-[#221C18] px-3 py-1.5 text-[11px] font-medium text-stone-300 transition cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Action Receipts Preview Cards */}
      {message.actionReceipts && message.actionReceipts.length > 0 && (
        <div className="space-y-2 pt-1">
          {message.actionReceipts.map((receipt, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-2.5 sm:p-3 text-emerald-200"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate text-white">
                    {receipt.title}
                  </p>
                  <p className="text-[10px] text-emerald-400/80 uppercase tracking-wider font-mono">
                    {receipt.type.replace(/_/g, " ")}
                  </p>
                </div>
              </div>

              {receipt.url && (
                <Link
                  href={receipt.url}
                  onClick={onLinkClick}
                  className="flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/30 active:scale-95 transition shrink-0 ml-2 cursor-pointer"
                >
                  <span>Open</span>
                  <ExternalLink size={11} />
                </Link>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Minimal GPT / Gemini-style icon action bar */}
      <div className="flex items-center gap-1.5 pt-0.5 text-[10px] text-stone-500">
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-stone-500 hover:bg-[#1E1916] hover:text-stone-200 transition cursor-pointer"
          title="Copy response"
          aria-label="Copy response"
        >
          {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
          <span className="text-[10px]">{copied ? "Copied" : "Copy"}</span>
        </button>
        <span className="font-mono text-[10px] text-stone-500/80 ml-1">
          {message.timestamp}
        </span>
      </div>
    </div>
  );
}

function AgentThinkingBubble() {
  const phases = [
    "Searching your workspace...",
    "Reading relevant context...",
    "Running workspace tools...",
    "Synthesizing response...",
  ];
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const stepTimer = setInterval(() => {
      setPhaseIdx((prev) => (prev + 1) % phases.length);
    }, 2200);
    const secTimer = setInterval(() => {
      setSeconds((prev) => prev + 1);
    }, 1000);
    return () => {
      clearInterval(stepTimer);
      clearInterval(secTimer);
    };
  }, [phases.length]);

  return (
    <div className="flex items-center gap-3 py-2 pl-1" role="status" aria-live="polite">
      <div className="relative flex h-8 w-10 shrink-0 items-center justify-center" aria-hidden="true">
        <span className="reqly-morph-left absolute h-3.5 w-3.5 rounded-full bg-gradient-to-br from-[#FDE68A] to-[#EA580C] shadow-[0_0_12px_rgba(249,115,22,0.72)]" />
        <span className="reqly-morph-right absolute h-3.5 w-3.5 rounded-full bg-gradient-to-br from-[#FB923C] to-[#C2410C] shadow-[0_0_12px_rgba(249,115,22,0.52)]" />
      </div>

      <div className="flex items-center gap-2 min-w-0">
        <span className="reqly-shimmer-text text-xs sm:text-sm font-medium truncate">
          {phases[phaseIdx]}
        </span>
        {seconds > 0 && (
          <span className="text-[11px] font-mono text-stone-500 tabular-nums shrink-0">
            {seconds}s
          </span>
        )}
      </div>
    </div>
  );
}

interface WorkspaceCopilotProps {
  initialUser?: { id: string; name: string; email: string; role: string } | null;
}

export function WorkspaceCopilot({ initialUser }: WorkspaceCopilotProps) {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [isVoiceOpen, setIsVoiceOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  // Launcher pill state: idle shows robot icon only; hover/focus/click reveals the full labelled button
  const [isLauncherExpanded, setLauncherExpanded] = useState(false);
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [loading, setLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);

  // Conversation history states
  const [showHistory, setShowHistory] = useState(false);
  const [conversations, setConversations] = useState<RecordedConversation[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Periodic ambient thought bubble nudge (every 2 minutes while closed)
  const [thoughtPrompt, setThoughtPrompt] = useState<{ label: string; prompt: string } | null>(null);
  const thoughtIndexRef = useRef(0);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Extract active project ID from URL if inside a project view
  const activeProjectId = React.useMemo(() => {
    if (!pathname) return null;
    const match = pathname.match(/\/project\/([a-zA-Z0-9-]+)/);
    return match ? match[1] : null;
  }, [pathname]);

  // Ambient "thinking" nudge bubble every 2 minutes while launcher is closed
  useEffect(() => {
    if (isOpen || isVoiceOpen) {
      setThoughtPrompt(null);
      return;
    }

    const prompts = activeProjectId
      ? [
          { label: "Summarize this project?", prompt: "Summarize this project's epics and pending stories" },
          { label: "Any blockers here?", prompt: "Check open tasks and priority bottlenecks" },
          { label: "Want to draft a story?", prompt: "Break down a new feature into user stories" },
          { label: "Check open bugs here?", prompt: "List open bugs in this project" },
        ]
      : [
          { label: "Need a project pulse?", prompt: "Show high-level overview of all workspace projects" },
          { label: "Check active tasks?", prompt: "List all active tasks currently running or in progress" },
          { label: "Spot any open bugs?", prompt: "List open bugs across the workspace" },
          { label: "Plan something new?", prompt: "Help me break down a new feature requirement" },
        ];

    let hideTimer: ReturnType<typeof setTimeout> | undefined;

    const triggerThought = () => {
      if (document.hidden) return;
      const next = prompts[thoughtIndexRef.current % prompts.length];
      thoughtIndexRef.current += 1;
      setThoughtPrompt(next);
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(() => setThoughtPrompt(null), 8500);
    };

    const initialTimer = setTimeout(triggerThought, 18000);
    const intervalTimer = setInterval(triggerThought, 120000);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(intervalTimer);
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, [isOpen, activeProjectId]);

  // Lock body scroll on mobile when drawer is open
  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen]);

  // Global Keyboard Shortcuts: Ctrl/Cmd+J (Chat), Alt+V (Voice), and custom event trigger
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setIsVoiceOpen(false);
        setIsOpen((prev) => !prev);
      } else if (e.altKey && e.key.toLowerCase() === "v") {
        e.preventDefault();
        setIsOpen(false);
        setIsVoiceOpen((prev) => !prev);
      } else if (e.key === "Escape" && isOpen) {
        setIsOpen(false);
      }
    };
    const handleCustomTrigger = () => {
      setIsVoiceOpen(false);
      setIsOpen(true);
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("storyboard:open-copilot", handleCustomTrigger);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("storyboard:open-copilot", handleCustomTrigger);
    };
  }, [isOpen]);

  // Focus textarea when opened (on desktop only, to avoid sudden keyboard pop on mobile)
  useEffect(() => {
    if (isOpen && window.innerWidth >= 768 && !showHistory) {
      setTimeout(() => textareaRef.current?.focus(), 150);
    }
  }, [isOpen, showHistory]);

  // Scroll to bottom on new messages
  useEffect(() => {
    if (isOpen && !showHistory) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, loading, isOpen, showHistory]);

  // Fetch conversations list when history is toggled or when Copilot opens
  const fetchConversations = async () => {
    setLoadingHistory(true);
    try {
      const res = await fetch("/api/bot/conversations", {
        headers: { "x-skip-loader": "1" },
      });
      const data = await res.json();
      const list = Array.isArray(data)
        ? data
        : Array.isArray(data?.conversations)
          ? data.conversations
          : [];
      if (res.ok) {
        setConversations(list);
      }
    } catch {
      // Ignore background error
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchConversations();
    }
  }, [isOpen]);

  // Start a fresh, clean chat session
  const handleStartNewChat = () => {
    setMessages([]);
    setConversationId(null);
    setShowHistory(false);
    toast.success("Started a new chat session");
  };

  // Switch to a recorded conversation from history
  const handleSelectConversation = async (conv: RecordedConversation) => {
    setLoading(true);
    setShowHistory(false);
    setConversationId(conv.id);

    try {
      const res = await fetch(`/api/bot/conversations?id=${conv.id}`, {
        headers: { "x-skip-loader": "1" },
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.messages)) {
        const loadedMessages: CopilotMessage[] = data.messages.map((m: any) => ({
          id: m.id,
          role: m.sender_type === "user" ? "user" : "assistant",
          content: m.content,
          actionReceipts: m.metadata?.actionReceipts || [],
          sources: Array.isArray(m.metadata?.sources) ? m.metadata.sources : [],
          toolCalls: Array.isArray(m.metadata?.toolCalls) ? m.metadata.toolCalls : [],
          timestamp: new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        }));
        setMessages(loadedMessages);
      } else {
        toast.error("Could not load recorded messages.");
      }
    } catch {
      toast.error("Failed to load conversation history.");
    } finally {
      setLoading(false);
    }
  };

  // Delete a recorded conversation
  const handleDeleteConversation = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/bot/conversations?id=${id}`, {
        method: "DELETE",
        headers: { "x-skip-loader": "1" },
      });
      if (res.ok) {
        setConversations((prev) => prev.filter((c) => c.id !== id));
        if (conversationId === id) {
          setMessages([]);
          setConversationId(null);
        }
        toast.success("Chat deleted from history");
      }
    } catch {
      toast.error("Failed to delete chat");
    }
  };

  // Send message to Copilot
  const handleSendMessage = async (
    textToSend?: string,
    options?: { allowWrites?: boolean },
  ) => {
    const text = (textToSend || inputValue).trim();
    if (!text || loading) return;

    const userMessage: CopilotMessage = {
      id: "usr-" + Date.now(),
      role: "user",
      content: options?.allowWrites ? `Confirmed: ${text}` : text,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    setMessages((prev) => [...prev, userMessage]);
    if (!options?.allowWrites) setInputValue("");
    setLoading(true);

    try {
      const res = await fetch("/api/bot/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-skip-loader": "1",
        },
        body: JSON.stringify({
          message: text,
          ...(conversationId ? { conversationId } : {}),
          ...(activeProjectId ? { projectId: activeProjectId } : {}),
          ...(options?.allowWrites ? { allowWrites: true } : {}),
        }),
      });

      const rawBody = await res.text();
      let data: any = null;
      try {
        data = rawBody ? JSON.parse(rawBody) : null;
      } catch {
        data = null;
      }

      if (!res.ok) {
        const friendly =
          data?.error ||
          data?.message ||
          (res.status >= 500
            ? "Sorry, I couldn't reach the assistant right now. Please try again in a moment."
            : "Something went wrong sending that message. Please try again.");
        throw new Error(friendly);
      }

      if (!data) {
        throw new Error("I received an empty response. Please try again.");
      }

      if (data.conversationId) {
        setConversationId(data.conversationId);
        // Refresh conversations in background so history reflects new chat
        fetchConversations();
      }

      const botMessage: CopilotMessage = {
        id: "bot-" + Date.now(),
        role: "assistant",
        content: data.reply ?? data.content ?? "No response generated.",
        actionReceipts: data.actionReceipts || [],
        sources: Array.isArray(data.sources) ? data.sources : [],
        toolCalls: Array.isArray(data.toolCalls) ? data.toolCalls : [],
        pendingActions: Array.isArray(data.pendingActions) ? data.pendingActions : [],
        originalPrompt: text,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };

      if (
        Array.isArray(data.toolCalls) &&
        data.toolCalls.some(
          (tc: { tool?: string; ok?: boolean }) =>
            tc?.ok &&
            (tc.tool === "start_task_timer" || tc.tool === "stop_task_timer"),
        )
      ) {
        window.dispatchEvent(new CustomEvent("reqly:timer-changed"));
      }

      setMessages((prev) => [...prev, botMessage]);

      if (data.actionReceipts && data.actionReceipts.length > 0) {
        toast.success(`Copilot executed ${data.actionReceipts.length} action(s)`);
      }
    } catch (err: any) {
      toast.error(err.message || "Something went wrong.");
      const errorMessage: CopilotMessage = {
        id: "err-" + Date.now(),
        role: "assistant",
        content: `⚠️ **Error:** ${err.message || "Failed to process request."}`,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmPendingAction = (message: CopilotMessage) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === message.id ? { ...m, pendingActions: [] } : m)),
    );
    const prompt = message.originalPrompt;
    if (prompt) {
      void handleSendMessage(prompt, { allowWrites: true });
    }
  };

  const handleDismissPendingAction = (messageId: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, pendingActions: [] } : m)),
    );
    toast.info("Write action cancelled.");
  };

  const starterSuggestions: Array<{
    title: string;
    subtitle: string;
    prompt: string;
    icon: "layers" | "sparkles" | "task" | "search";
  }> = activeProjectId
    ? [
        {
          title: "Project Pulse",
          subtitle: "Summarize epics & pending stories",
          prompt: "Summarize this project's epics and pending stories",
          icon: "layers",
        },
        {
          title: "Break Down Auth",
          subtitle: "Turn requirement into stories",
          prompt: "Break down: User can authenticate with Google & Email",
          icon: "sparkles",
        },
        {
          title: "Create Urgent Task",
          subtitle: "Set up Stripe webhook handler",
          prompt: "Create an urgent task: Set up Stripe webhook handler",
          icon: "task",
        },
        {
          title: "Find Bottlenecks",
          subtitle: "Scan open tasks & blockers",
          prompt: "Check open tasks and priority bottlenecks",
          icon: "search",
        },
      ]
    : [
        {
          title: "Workspace Overview",
          subtitle: "High-level view of all projects",
          prompt: "Show high-level overview of all workspace projects",
          icon: "layers",
        },
        {
          title: "Active Projects",
          subtitle: "List everything in progress",
          prompt: "List all active projects in the workspace",
          icon: "sparkles",
        },
        {
          title: "AC Best Practices",
          subtitle: "Structure criteria for a new MVP",
          prompt: "How do I structure acceptance criteria for a new MVP?",
          icon: "search",
        },
        {
          title: "Open Tasks Count",
          subtitle: "Check unfinished work across teams",
          prompt: "How many unfinished tasks are currently open?",
          icon: "task",
        },
      ];

  return (
    <>
      {/* 1. Ambient Voice + Halo Launcher Cluster — hidden when Chat or Voice stage is open */}
      {!isOpen && !isVoiceOpen && (
        <div className="fixed bottom-20 right-2.5 sm:bottom-6 sm:right-5 z-40 flex items-center gap-2.5 transition-all duration-200">
          {/* Dedicated Voice Control Trigger Button (Left of Chatbot) */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setThoughtPrompt(null);
              setIsOpen(false);
              setIsVoiceOpen(true);
            }}
            className="reqly-copilot-trigger group relative grid h-10 w-10 sm:h-11 sm:w-11 shrink-0 place-items-center rounded-full bg-[#120D0A]/95 border border-[#F97316]/40 hover:border-[#F97316]/85 text-[#FB923C] shadow-[0_12px_30px_rgba(0,0,0,0.48),inset_0_0_16px_rgba(249,115,22,0.14)] transition-all duration-300 hover:scale-105 active:scale-95 focus:outline-none focus:ring-2 focus:ring-[#F97316]/60 cursor-pointer"
            aria-label="Open REQly Voice Control"
            title="REQly Voice Control (Alt + V)"
          >
            <Mic size={17} className="reqly-copilot-trigger-icon transition-transform group-hover:scale-110" />
          </button>

          {/* Chatbot Visor Launcher Pill */}
          <div
            className="relative"
            onMouseEnter={() => {
              setLauncherExpanded(true);
              setThoughtPrompt(null);
            }}
            onMouseLeave={() => setLauncherExpanded(false)}
          >
            {/* Ambient Thinking Bubble Nudge (pops every 2 minutes) */}
            {thoughtPrompt && !isLauncherExpanded && (
              <div className="absolute bottom-full right-0 mb-3.5 flex flex-col items-end pointer-events-none">
                <div className="reqly-thought-bubble pointer-events-auto relative flex items-center gap-2 rounded-2xl px-3 py-2 text-xs text-stone-100 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setInputValue(thoughtPrompt.prompt);
                      setThoughtPrompt(null);
                      setShowHistory(false);
                      setIsOpen(true);
                    }}
                    className="flex items-center gap-2 text-left cursor-pointer"
                    title="Ask REQly Copilot"
                  >
                    <span className="flex items-center gap-0.5 shrink-0" aria-hidden="true">
                      <span className="h-1 w-1 rounded-full bg-orange-400 animate-bounce [animation-delay:-0.25s]" />
                      <span className="h-1 w-1 rounded-full bg-orange-300 animate-bounce [animation-delay:-0.12s]" />
                      <span className="h-1 w-1 rounded-full bg-orange-400 animate-bounce" />
                    </span>
                    <span className="reqly-shimmer-text font-medium">
                      {thoughtPrompt.label}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setThoughtPrompt(null);
                    }}
                    className="rounded-full p-0.5 text-stone-500 hover:text-stone-200 transition cursor-pointer"
                    aria-label="Dismiss suggestion"
                  >
                    <X size={11} />
                  </button>
                </div>
                {/* Trailing thinking dots leading down to the visor button */}
                <div className="flex flex-col items-end pr-6 pt-1 gap-1" aria-hidden="true">
                  <span className="reqly-thought-dot-lg h-2 w-2 rounded-full" />
                  <span className="reqly-thought-dot-sm mr-2 h-1.5 w-1.5 rounded-full" />
                </div>
              </div>
            )}

            <div className="reqly-halo-ring rounded-full p-[1.5px] transition-transform duration-300 hover:scale-105 active:scale-95">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLauncherExpanded(false);
                  setIsVoiceOpen(false);
                  setIsOpen(true);
                }}
                onFocus={() => setLauncherExpanded(true)}
                onBlur={() => setLauncherExpanded(false)}
                className={`reqly-copilot-trigger group relative z-10 flex items-center justify-center rounded-full bg-[#120D0A]/95 shadow-[inset_0_0_18px_rgba(249,115,22,0.16)] text-white focus:outline-none focus:ring-2 focus:ring-[#F97316]/60 cursor-pointer transition-all duration-300 ${
                  isLauncherExpanded ? "gap-2.5 px-4 h-10 sm:h-11" : "h-10 w-[68px] sm:h-11 sm:w-[76px]"
                }`}
                aria-label="Open REQly AI Copilot"
                aria-expanded={isLauncherExpanded}
                title="Open REQly AI Copilot (Ctrl + J)"
              >
                <div className="relative flex items-center justify-center" aria-hidden="true">
                  <div className="reqly-visor-look flex items-center gap-3">
                    <span className="reqly-visor-eye reqly-trigger-eye block h-3 w-2.5 rounded-full bg-gradient-to-b from-[#FEF3C7] to-[#FB923C] shadow-[0_0_12px_#F97316]" />
                    <span className="reqly-visor-eye reqly-trigger-eye block h-3 w-2.5 rounded-full bg-gradient-to-b from-[#FEF3C7] to-[#FB923C] shadow-[0_0_12px_#F97316]" />
                  </div>
                </div>
                {isLauncherExpanded && (
                  <span className="text-xs font-semibold tracking-wide text-white whitespace-nowrap">
                    Copilot
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1b. Dedicated Centralized Voice Control Overlay (Living Halo + RAG) */}
      <VoiceControlOverlay
        isOpen={isVoiceOpen}
        onClose={() => setIsVoiceOpen(false)}
        onSwitchToChat={() => {
          setIsVoiceOpen(false);
          setShowHistory(false);
          setIsOpen(true);
        }}
        onNewChat={handleStartNewChat}
        onOpenHistory={() => {
          setIsVoiceOpen(false);
          setShowHistory(true);
          setIsOpen(true);
          void fetchConversations();
        }}
        conversationId={conversationId}
        setConversationId={setConversationId}
        activeProjectId={activeProjectId}
        onAppendExchange={(uMsg, aMsg) => {
          setMessages((prev) => [...prev, uMsg, aMsg]);
        }}
        onConfirmAction={handleConfirmPendingAction}
        onDismissAction={handleDismissPendingAction}
        onRefreshHistory={() => {
          void fetchConversations();
        }}
      />

      {/* 2. Living Halo Frameless Stage (No enclosing drawer or sidebar box!) */}
      {isOpen && (
        <div
          className="reqly-halo-stage fixed inset-0 z-[95] flex flex-col justify-between"
          role="dialog"
          aria-modal="true"
          aria-label="REQly Copilot"
        >
          {/* Soft radial vignette backdrop (click anywhere outside chips to dismiss) */}
          <div
            className="reqly-halo-backdrop fixed inset-0 transition-opacity duration-300"
            onClick={() => setIsOpen(false)}
          />

          {/* Floating Top Micro Control Pills (zero full-width header bar) */}
          <div className="relative z-10 flex items-center justify-between gap-2 px-3 sm:px-6 pt-3 sm:pt-5 pointer-events-none">
            {/* Left identity pill */}
            <div className="reqly-halo-action-pill pointer-events-auto flex items-center gap-2 rounded-full pl-1.5 pr-3 py-1 text-xs">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-gradient-to-tr from-[#C2410C] to-[#F97316] shadow-sm shadow-orange-500/30">
                <CopilotVisorIcon size={15} variant="mono" />
              </span>
              <span className="font-semibold text-white tracking-tight whitespace-nowrap">
                REQly Copilot
              </span>
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-medium text-emerald-300 whitespace-nowrap">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                {activeProjectId ? "Project" : "Live"}
              </span>
              {conversationId && (
                <span className="hidden md:inline font-mono text-[10px] text-orange-300/90">
                  #{conversationId.slice(0, 6)}
                </span>
              )}
            </div>

            {/* Right action pill cluster */}
            <div className="pointer-events-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleStartNewChat}
                className="reqly-halo-action-pill flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-stone-100 transition cursor-pointer"
                title="Start a new conversation"
              >
                <Plus size={13} className="text-[#FB923C]" />
                <span className="hidden sm:inline">New</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowHistory((prev) => !prev);
                  if (!showHistory) fetchConversations();
                }}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium border transition cursor-pointer ${
                  showHistory
                    ? "bg-[#F97316] text-white border-[#F97316] shadow-md shadow-orange-500/30"
                    : "reqly-halo-action-pill text-stone-200"
                }`}
                title="View recorded chat history"
              >
                <History size={13} />
                <span className="hidden sm:inline">History</span>
                {conversations.length > 0 && (
                  <span
                    className={`rounded-full px-1.5 text-[10px] font-bold ${
                      showHistory ? "bg-black/25 text-white" : "bg-orange-500/15 text-[#FB923C]"
                    }`}
                  >
                    {conversations.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setIsExpanded((prev) => !prev)}
                className="reqly-halo-action-pill hidden md:inline-flex items-center justify-center rounded-full p-1.5 text-stone-300 transition cursor-pointer"
                title={isExpanded ? "Compact view" : "Wide view for tables"}
              >
                {isExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              </button>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="reqly-halo-action-pill inline-flex items-center justify-center rounded-full p-1.5 text-stone-300 hover:text-white transition cursor-pointer"
                title="Close (Esc)"
                aria-label="Close Copilot"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* Floating Center Stream — Completely Frameless (No Box Container!) */}
          <div
            className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-end px-3 sm:px-6 overflow-hidden pointer-events-none"
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsOpen(false);
            }}
          >
            {showHistory ? (
              /* Floating Frosted History Stack */
              <div className="reqly-halo-history reqly-halo-rise pointer-events-auto w-full max-w-[560px] max-h-[68vh] rounded-[28px] p-4 sm:p-5 flex flex-col gap-3 mb-4">
                <div className="flex items-center justify-between pb-2.5 border-b border-white/10">
                  <div>
                    <h4 className="text-sm font-semibold text-white">Recent Threads</h4>
                    <p className="text-[11px] text-zinc-400">Pick a conversation to float back in</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleStartNewChat}
                    className="flex items-center gap-1.5 rounded-full bg-[#F97316] text-white px-3 py-1 text-xs font-semibold hover:bg-[#EA580C] transition cursor-pointer"
                  >
                    <Plus size={13} />
                    <span>New</span>
                  </button>
                </div>

                <div className="reqly-no-scrollbar flex-1 overflow-y-auto space-y-1.5">
                  {loadingHistory ? (
                    <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-zinc-400">
                      <Loader2 size={18} className="animate-spin text-[#F97316]" />
                      <span>Loading threads...</span>
                    </div>
                  ) : conversations.length === 0 ? (
                    <div className="py-10 text-center space-y-2">
                      <MessageSquare size={22} className="mx-auto text-zinc-500" />
                      <p className="text-xs font-medium text-zinc-300">No recorded threads yet</p>
                    </div>
                  ) : (
                    conversations.map((conv) => {
                      const isActive = conv.id === conversationId;
                      return (
                        <div
                          key={conv.id}
                          onClick={() => handleSelectConversation(conv)}
                          className={`group flex items-center justify-between rounded-2xl px-3.5 py-2.5 border transition cursor-pointer ${
                            isActive
                              ? "bg-[#1E1916] border-[#F97316]/60 text-white"
                              : "bg-[#12100E]/70 border-[#26211D]/80 text-zinc-300 hover:border-[#F97316]/40 hover:bg-[#1A1614] hover:text-white"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <MessageSquare
                              size={14}
                              className={isActive ? "text-[#FB923C] shrink-0" : "text-zinc-500 group-hover:text-[#FB923C] shrink-0"}
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate text-white">{conv.title}</p>
                              <p className="text-[10px] text-zinc-400 font-mono flex items-center gap-1.5 mt-0.5">
                                <Clock size={10} />
                                {new Date(conv.updated_at || conv.created_at).toLocaleDateString([], {
                                  month: "short",
                                  day: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                                {isActive && <span className="text-[#FB923C] font-sans font-medium">· Active</span>}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => handleDeleteConversation(e, conv.id)}
                            className="rounded-full p-1.5 text-zinc-500 hover:bg-rose-500/20 hover:text-rose-400 transition opacity-0 group-hover:opacity-100 cursor-pointer"
                            title="Delete conversation"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : messages.length === 0 ? (
              /* Empty State — Ambient Floating Visor + Loose Capsules */
              <div className="reqly-halo-rise pointer-events-auto w-full max-w-[680px] flex flex-col items-center text-center pb-5 sm:pb-7">
                <div className="relative mb-5" aria-hidden="true">
                  <div className="absolute -inset-x-6 -inset-y-4 rounded-full bg-orange-500/20 blur-2xl pointer-events-none" />
                  <div className="reqly-hero-visor relative flex h-12 w-24 items-center justify-center rounded-full">
                    <div className="reqly-visor-look flex items-center gap-4">
                      <span className="reqly-visor-eye block h-4 w-3.5 rounded-full bg-gradient-to-b from-[#FEF3C7] to-[#FB923C] shadow-[0_0_14px_#F97316]" />
                      <span className="reqly-visor-eye block h-4 w-3.5 rounded-full bg-gradient-to-b from-[#FEF3C7] to-[#FB923C] shadow-[0_0_14px_#F97316]" />
                    </div>
                  </div>
                </div>

                <h4 className="text-xl sm:text-2xl font-semibold tracking-tight text-white mb-1.5">
                  Hi {initialUser?.name || "there"}, what should we build?
                </h4>
                <p className="text-xs sm:text-sm text-stone-400 max-w-md mb-6">
                  Ask in plain language — replies float right here without leaving your page.
                </p>

                {/* Loose Floating Action Capsules */}
                <div className="flex flex-wrap items-center justify-center gap-2 max-w-[620px] mb-5">
                  {starterSuggestions.map((item, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleSendMessage(item.prompt)}
                      disabled={loading}
                      className="reqly-halo-action-pill group inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium text-stone-100 transition-all hover:-translate-y-0.5 active:scale-95 cursor-pointer"
                    >
                      <span className="text-orange-400">
                        {item.icon === "layers" && <Layers size={13} />}
                        {item.icon === "sparkles" && <FolderGit2 size={13} />}
                        {item.icon === "task" && <CheckSquare size={13} />}
                        {item.icon === "search" && <Search size={13} />}
                      </span>
                      <span>{item.title}</span>
                      <ArrowUpRight size={12} className="text-stone-500 group-hover:text-orange-400 transition-colors" />
                    </button>
                  ))}
                </div>

                {/* Tiny Recent Thread Pills */}
                {conversations.length > 0 && (
                  <div className="flex flex-wrap items-center justify-center gap-1.5 max-w-[600px]">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-stone-500 mr-1">
                      Recent:
                    </span>
                    {conversations.slice(0, 3).map((conv) => (
                      <button
                        key={conv.id}
                        type="button"
                        onClick={() => handleSelectConversation(conv)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#12100E]/65 px-2.5 py-1 text-[11px] text-stone-300 hover:border-orange-500/40 hover:text-white transition cursor-pointer max-w-[190px]"
                      >
                        <MessageSquare size={10} className="text-orange-400/80 shrink-0" />
                        <span className="truncate">{conv.title}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              /* Floating Conversation Chips — Direct on Vignette */
              <div
                className={`reqly-halo-stream-mask pointer-events-auto w-full flex-1 min-h-0 overflow-y-auto overscroll-contain pt-6 pb-4 space-y-3.5 text-xs sm:text-sm transition-all duration-300 ${
                  isExpanded ? "max-w-[980px]" : "max-w-[700px]"
                }`}
              >
                {messages.map((m) => {
                  const isUser = m.role === "user";
                  return (
                    <div
                      key={m.id}
                      className={`reqly-halo-rise flex gap-2.5 sm:gap-3 ${
                        isUser ? "justify-end" : "justify-start"
                      }`}
                    >
                      {!isUser && (
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#14100D]/90 border border-[#F97316]/35 mt-0.5 shadow-lg shadow-black/40">
                          <CopilotVisorIcon size={19} variant="solid" />
                        </div>
                      )}

                      <div className={isUser ? "max-w-[85%] sm:max-w-[76%]" : "max-w-[92%] sm:max-w-[88%] min-w-0"}>
                        {isUser ? (
                          <div className="reqly-halo-user-chip rounded-[22px] rounded-br-md bg-gradient-to-br from-[#FB923C] to-[#EA580C] text-white px-4 py-2.5 leading-relaxed shadow-[0_12px_30px_rgba(249,115,22,0.35)] font-medium">
                            <div className="whitespace-pre-wrap font-sans text-xs sm:text-sm break-words">
                              {m.content}
                            </div>
                            <div className="text-[10px] mt-1 font-mono text-amber-100/90 text-right">
                              {m.timestamp}
                            </div>
                          </div>
                        ) : (
                          <div className="reqly-halo-chip rounded-[26px] rounded-tl-md px-4 py-3 sm:px-5 sm:py-3.5">
                            <AssistantMessageBubble
                              message={m}
                              onLinkClick={() => setIsOpen(false)}
                              onConfirmAction={handleConfirmPendingAction}
                              onDismissAction={handleDismissPendingAction}
                              loading={loading}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {loading && (
                  <div className="reqly-halo-rise">
                    <AgentThinkingBubble />
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          {/* Signature Bottom Living Ember Halo Prompt Pill */}
          <div className="relative z-10 w-full flex flex-col items-center px-3 sm:px-6 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] sm:pb-6 pt-2 pointer-events-none">
            <div
              className={`reqly-halo-pill-in pointer-events-auto w-full transition-all duration-300 ${
                isExpanded ? "max-w-[820px]" : "max-w-[680px]"
              }`}
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setShowHistory(false);
                  handleSendMessage();
                }}
                className="reqly-halo-pill-inner reqly-halo-composer relative z-10 flex items-center gap-2 sm:gap-2.5 rounded-full border border-white/12 pl-2 pr-2 py-1.5 sm:pl-2.5 sm:pr-2.5 sm:py-2 shadow-[0_18px_48px_rgba(0,0,0,0.55)] focus-within:border-[#F97316]/60 transition-colors"
              >
                {/* Animated Bot Visor Dome */}
                <div
                  className={`grid h-9 w-9 sm:h-10 sm:w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#FB923C] to-[#EA580C] shadow-[0_0_20px_rgba(249,115,22,0.45)] transition-transform ${
                    loading ? "scale-105" : ""
                  }`}
                >
                  <CopilotVisorIcon size={22} variant="mono" />
                </div>

                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      setShowHistory(false);
                      handleSendMessage();
                    }
                  }}
                  placeholder={
                    activeProjectId
                      ? "Ask about this project, create stories or tasks…"
                      : "Ask REQly anything…"
                  }
                  className="max-h-24 sm:max-h-28 min-h-[36px] flex-1 resize-none border-0 bg-transparent px-1 py-2 text-base sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-0"
                />

                <button
                  type="submit"
                  disabled={!inputValue.trim() || loading}
                  className="grid h-9 w-9 sm:h-10 sm:w-10 shrink-0 place-items-center rounded-full bg-[#F97316] text-white transition hover:bg-[#EA580C] hover:scale-105 active:scale-95 disabled:opacity-40 disabled:hover:scale-100 disabled:cursor-not-allowed shadow-md shadow-[#F97316]/35 cursor-pointer"
                  aria-label="Send message"
                >
                  {loading ? <Loader2 size={16} className="animate-spin" /> : <Send size={15} />}
                </button>
              </form>

              <div className="mt-2 flex items-center justify-center gap-3 text-[10px] text-stone-500 font-mono">
                <span>Enter to send</span>
                <span>·</span>
                <span>Shift+Enter new line</span>
                <span className="hidden sm:inline">·</span>
                <span className="hidden sm:inline">Ctrl+J · Esc</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
