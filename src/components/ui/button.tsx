import * as React from "react"

export function Button({ className = "", variant, size, children, ...props }: any) {
  const allowWrap = /\bwhitespace-(normal|pre|break-spaces)\b/.test(className);
  const allowShrink = /\bshrink\b/.test(className) && !/\bshrink-0\b/.test(className);

  const base = [
    "inline-flex items-center justify-center gap-1.5 rounded-lg text-[13px] sm:text-sm font-medium leading-none text-center transition-all duration-150 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:border-indigo-500 disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0 cursor-pointer select-none",
    allowWrap ? "py-2 leading-snug" : "whitespace-nowrap",
    allowShrink ? "" : "shrink-0",
  ]
    .filter(Boolean)
    .join(" ");

  let variants =
    "bg-indigo-600 text-white hover:bg-indigo-700 shadow-2xs border border-indigo-600/10 font-semibold";
  if (variant === "outline")
    variants =
      "border border-slate-200/90 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-700 hover:text-slate-900 shadow-2xs";
  else if (variant === "ghost")
    variants = "hover:bg-slate-100/80 hover:text-slate-900 bg-transparent text-slate-600";
  else if (variant === "destructive")
    variants = "bg-rose-600 text-white hover:bg-rose-700 shadow-2xs border border-rose-600/10 font-semibold";
  else if (variant === "secondary")
    variants = "bg-slate-100 text-slate-800 hover:bg-slate-200/80 border border-slate-200/70 font-medium";

  let sizes = allowWrap ? "min-h-9 h-auto px-3.5" : "h-9 px-3.5";
  if (size === "sm") sizes = allowWrap ? "min-h-8 h-auto rounded-lg px-3 text-xs sm:text-[13px]" : "h-8 rounded-lg px-3 text-xs sm:text-[13px]";
  if (size === "lg") sizes = allowWrap ? "min-h-10 h-auto rounded-lg px-5" : "h-10 rounded-lg px-5";
  if (size === "icon") sizes = "h-9 w-9 p-0 shrink-0";

  return (
    <button className={`${base} ${variants} ${sizes} ${className}`.trim()} {...props}>
      {children}
    </button>
  );
}
