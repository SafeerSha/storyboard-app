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
        "relative overflow-hidden bg-gradient-to-r from-[#F97316] to-[#EA580C] text-white hover:brightness-110 active:translate-y-[0.5px] border border-[#FB923C]/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_20px_rgba(234,88,12,0.34)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_8px_26px_rgba(249,115,22,0.45)] font-semibold focus-visible:outline-[#F97316] before:pointer-events-none before:absolute before:inset-0 before:bg-gradient-to-r before:from-transparent before:via-white/25 before:to-transparent before:animate-[button-shine_3.2s_ease-in-out_infinite]",
      secondary:
        "bg-gradient-to-b from-[#1A1614] to-[#12100E] text-white border border-[#26211D] hover:border-[#F97316]/45 hover:bg-[#211C18] active:scale-[0.99] shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_2px_8px_rgba(0,0,0,0.45)] focus-visible:outline-[#F97316]",
      outline:
        "bg-transparent text-white border border-[#26211D] hover:bg-[#1A1614]/80 hover:border-[#F97316]/45 hover:text-white focus-visible:outline-[#F97316]",
      ghost:
        "bg-transparent text-[#E7E5E4] hover:bg-[#1A1614]/70 hover:text-white focus-visible:outline-[#F97316]",
      danger:
        "bg-rose-500/15 text-rose-300 border border-rose-400/30 hover:bg-rose-500/25 focus-visible:outline-[#E11D48]",
      "danger-solid":
        "bg-gradient-to-b from-[#E83B61] to-[#D01944] text-white hover:brightness-105 active:translate-y-[0.5px] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_1.5px_3px_rgba(200,20,50,0.25)] border border-[#BE123C] focus-visible:outline-[#E11D48]",
      brand:
        "relative overflow-hidden bg-gradient-to-r from-[#F97316] to-[#EA580C] text-white hover:brightness-110 active:translate-y-[0.5px] border border-[#FB923C]/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_20px_rgba(234,88,12,0.34)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_8px_26px_rgba(249,115,22,0.45)] font-semibold focus-visible:outline-[#F97316] before:pointer-events-none before:absolute before:inset-0 before:bg-gradient-to-r before:from-transparent before:via-white/25 before:to-transparent before:animate-[button-shine_3.2s_ease-in-out_infinite]",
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
