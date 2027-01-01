import React from "react";
import { Ban, Check, AlertCircle, Clock, CheckCircle2, Circle, Sparkles } from "lucide-react";

export type BadgeVariant =
  | "new"
  | "active"
  | "done"
  | "not_a_bug"
  | "draft"
  | "review"
  | "changes_requested"
  | "approved"
  | "in_development"
  | "completed"
  | "neutral"
  | "brand"
  | "success"
  | "warning"
  | "danger";

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: "sm" | "md";
  showIcon?: boolean;
  children?: React.ReactNode;
}

const variantStyles: Record<
  BadgeVariant,
  { bg: string; text: string; border: string; icon: React.ComponentType<{ size: number; className?: string }> | null; label: string }
> = {
  new: {
    bg: "bg-sky-500/15",
    text: "text-sky-300",
    border: "border-sky-400/30",
    icon: Sparkles,
    label: "New",
  },
  active: {
    bg: "bg-gradient-to-b from-[#F97316]/20 to-[#EA580C]/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]",
    text: "text-[#FB923C]",
    border: "border-[#F97316]/35",
    icon: Clock,
    label: "Active",
  },
  done: {
    bg: "bg-emerald-500/15",
    text: "text-emerald-300",
    border: "border-emerald-400/30",
    icon: CheckCircle2,
    label: "Done",
  },
  not_a_bug: {
    bg: "bg-zinc-500/15",
    text: "text-zinc-300",
    border: "border-zinc-500/35",
    icon: Ban,
    label: "Not a Bug",
  },
  draft: {
    bg: "bg-white/5",
    text: "text-slate-300",
    border: "border-white/12",
    icon: Circle,
    label: "Draft",
  },
  review: {
    bg: "bg-amber-500/15",
    text: "text-amber-300",
    border: "border-amber-400/35",
    icon: Clock,
    label: "Review",
  },
  changes_requested: {
    bg: "bg-rose-500/15",
    text: "text-rose-300",
    border: "border-rose-400/35",
    icon: AlertCircle,
    label: "Changes requested",
  },
  approved: {
    bg: "bg-emerald-500/15",
    text: "text-emerald-300",
    border: "border-emerald-400/30",
    icon: Check,
    label: "Approved",
  },
  in_development: {
    bg: "bg-blue-500/15",
    text: "text-blue-300",
    border: "border-blue-400/30",
    icon: Clock,
    label: "In development",
  },
  completed: {
    bg: "bg-emerald-500/15",
    text: "text-emerald-300",
    border: "border-emerald-400/30",
    icon: CheckCircle2,
    label: "Completed",
  },
  neutral: {
    bg: "bg-white/5",
    text: "text-slate-300",
    border: "border-white/12",
    icon: null,
    label: "",
  },
  brand: {
    bg: "bg-gradient-to-b from-[#F97316]/22 to-[#F97316]/12 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]",
    text: "text-[#FB923C]",
    border: "border-[#F97316]/40",
    icon: null,
    label: "",
  },
  success: {
    bg: "bg-emerald-500/15",
    text: "text-emerald-300",
    border: "border-emerald-400/30",
    icon: Check,
    label: "",
  },
  warning: {
    bg: "bg-amber-500/15",
    text: "text-amber-300",
    border: "border-amber-400/35",
    icon: Clock,
    label: "",
  },
  danger: {
    bg: "bg-rose-500/15",
    text: "text-rose-300",
    border: "border-rose-400/35",
    icon: AlertCircle,
    label: "",
  },
};

export function Badge({
  variant = "neutral",
  size = "sm",
  showIcon = true,
  children,
  className = "",
  ...props
}: BadgeProps) {
  const conf = variantStyles[variant] || variantStyles.neutral;
  const Icon = conf.icon;
  const content = children ?? conf.label;

  const sizeClasses =
    size === "sm"
      ? "px-2 py-0.5 text-[11px] font-medium tracking-tight gap-1"
      : "px-2.5 py-1 text-xs font-medium tracking-tight gap-1.5";

  return (
    <span
      className={`inline-flex items-center rounded-full border shrink-0 ${conf.bg} ${conf.text} ${conf.border} ${sizeClasses} ${className}`}
      {...props}
    >
      {showIcon && Icon && <Icon size={size === "sm" ? 11 : 13} className="shrink-0 stroke-[2.5]" />}
      <span>{content}</span>
    </span>
  );
}
