import * as React from "react"

export function Select({ value, onValueChange, children, className, disabled }: any) {
  let triggerClass = "";
  React.Children.forEach(children, (child: any) => {
    if (child && child.type === SelectTrigger && child.props?.className) {
      triggerClass = child.props.className;
    }
  });
  const combinedClass = `${triggerClass} ${className || ""}`.trim();
  const hasCustomWidth = /\bw-(\S+)/.test(combinedClass);
  const hasCustomHeight = /\bh-(\d+)\b/.test(combinedClass);

  return (
    <select
      value={value}
      disabled={disabled}
      onChange={e => onValueChange?.(e.target.value)}
      className={`flex ${hasCustomHeight ? "" : "h-9"} min-w-0 max-w-full ${hasCustomWidth ? "" : "w-full"} rounded-lg border border-slate-200/90 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.02)] hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 transition-all duration-150 cursor-pointer ${combinedClass}`}
    >
      {children}
    </select>
  );
}
export function SelectTrigger({ children }: any) { return <>{children}</>; }
export function SelectValue({ children }: any) { return <></>; }
export function SelectContent({ children }: any) { return <>{children}</>; }
export function SelectItem({ value, children }: any) { return <option value={value}>{children}</option>; }
