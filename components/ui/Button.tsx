import React, { forwardRef } from "react";
import { Loader2 } from "lucide-react";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "danger"
  | "danger-solid"
  | "brand";

export type ButtonSize = "sm" | "md" | "lg" | "icon" | "icon-sm";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "secondary",
      size = "md",
      isLoading = false,
      leftIcon,
      rightIcon,
      children,
      className = "",
      disabled,
      ...props
    },
    ref
  ) => {
    const baseStyles =
      "inline-flex items-center justify-center font-medium transition-all select-none disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-2 shrink-0 cursor-pointer";

    const variantStyles: Record<ButtonVariant, string> = {
      primary:
        "relative overflow-hidden bg-[#CCA038] text-[#0C0914] hover:bg-[#D9AC43] active:bg-[#B88E2E] active:translate-y-[0.5px] border border-[#B88E2E] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),inset_0_-2px_0_rgba(12,9,20,0.32),0_2px_6px_rgba(0,0,0,0.4)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.55),inset_0_-2px_0_rgba(12,9,20,0.35),0_4px_14px_rgba(204,160,56,0.3)] active:shadow-[inset_0_2px_4px_rgba(12,9,20,0.45)] font-semibold focus-visible:outline-[#CCA038] before:pointer-events-none before:absolute before:inset-0 before:bg-gradient-to-r before:from-transparent before:via-white/40 before:to-transparent before:animate-[button-shine_3.2s_ease-in-out_infinite]",
      secondary:
        "bg-gradient-to-b from-[#1F1835] to-[#151024] text-white border border-[#292142] hover:border-[#C084FC]/50 hover:bg-[#251D3D] active:scale-[0.99] shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_2px_8px_rgba(6,3,15,0.5)] focus-visible:outline-[#C084FC]",
      outline:
        "bg-transparent text-white border border-[#292142] hover:bg-[#1F1835]/70 hover:border-[#C084FC]/50 hover:text-white focus-visible:outline-[#C084FC]",
      ghost:
        "bg-transparent text-[#F8FAFC] hover:bg-[#1F1835]/60 hover:text-white focus-visible:outline-[#C084FC]",
      danger:
        "bg-rose-500/15 text-rose-300 border border-rose-400/30 hover:bg-rose-500/25 focus-visible:outline-[#E11D48]",
      "danger-solid":
        "bg-gradient-to-b from-[#E83B61] to-[#D01944] text-white hover:brightness-105 active:translate-y-[0.5px] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_1.5px_3px_rgba(200,20,50,0.25)] border border-[#BE123C] focus-visible:outline-[#E11D48]",
      brand:
        "relative overflow-hidden bg-[#CCA038] text-[#0C0914] hover:bg-[#D9AC43] active:bg-[#B88E2E] active:translate-y-[0.5px] border border-[#B88E2E] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),inset_0_-2px_0_rgba(12,9,20,0.32),0_2px_6px_rgba(0,0,0,0.4)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.55),inset_0_-2px_0_rgba(12,9,20,0.35),0_4px_14px_rgba(204,160,56,0.3)] active:shadow-[inset_0_2px_4px_rgba(12,9,20,0.45)] font-semibold focus-visible:outline-[#CCA038] before:pointer-events-none before:absolute before:inset-0 before:bg-gradient-to-r before:from-transparent before:via-white/40 before:to-transparent before:animate-[button-shine_3.2s_ease-in-out_infinite]",
    };

    const sizeStyles: Record<ButtonSize, string> = {
      sm: "h-8 px-3 text-xs rounded-xl gap-1.5",
      md: "h-10 px-4 py-2 text-xs sm:text-sm rounded-xl gap-2",
      lg: "h-11 px-5 text-sm rounded-xl gap-2",
      icon: "h-10 w-10 rounded-xl p-0",
      "icon-sm": "h-8 w-8 rounded-xl p-0",
    };

    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        className={`${baseStyles} ${variantStyles[variant]} ${sizeStyles[size]} ${className}`}
        {...props}
      >
        {isLoading ? (
          <Loader2 size={size === "sm" || size === "icon-sm" ? 13 : 15} className="animate-spin shrink-0" />
        ) : (
          leftIcon && <span className="shrink-0">{leftIcon}</span>
        )}
        {children}
        {!isLoading && rightIcon && <span className="shrink-0">{rightIcon}</span>}
      </button>
    );
  }
);

Button.displayName = "Button";
