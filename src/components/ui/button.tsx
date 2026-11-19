import * as React from "react"

export function Button({ className = "", variant, size, children, ...props }: any) {
  const base =
    "inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-semibold leading-snug text-center max-w-full transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0 cursor-pointer";

  let variants = "bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs";
  if (variant === "outline")
    variants = "border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-700 shadow-2xs";
  else if (variant === "ghost")
    variants = "hover:bg-slate-100 hover:text-slate-900 bg-transparent text-slate-600";
  else if (variant === "destructive")
    variants = "bg-rose-600 text-white hover:bg-rose-700 shadow-xs";
  else if (variant === "secondary")
    variants = "bg-slate-100 text-slate-800 hover:bg-slate-200";

  const isIconOnly = size === "icon" || /\bw-(7|8|9|10|11|12)\b/.test(className);

  let sizes = "min-h-10 h-auto px-4 py-2";
  if (size === "sm") sizes = "min-h-9 h-auto rounded-lg px-3 py-1.5 text-xs sm:text-sm";
  if (size === "lg") sizes = "min-h-11 h-auto rounded-lg px-6 py-2.5";
  if (size === "icon") sizes = "h-9 w-9 p-0 shrink-0";

  // Chuyển chiều cao cứng h-8..h-12 thành min-h-* h-auto cho nút chữ để khi thu hẹp không tràn viền
  const normalizedClass = isIconOnly
    ? className
    : className.replace(/(^|\s)h-(7|8|9|10|11|12)(?=\s|$)/g, "$1min-h-$2 h-auto py-1.5");

  return (
    <button className={`${base} ${variants} ${sizes} ${normalizedClass}`.trim()} {...props}>
      {children}
    </button>
  );
}
