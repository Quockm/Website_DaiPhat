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

  return (
    <select
      value={value}
      disabled={disabled}
      onChange={e => onValueChange?.(e.target.value)}
      className={`flex h-10 ${hasCustomWidth ? "" : "w-full"} rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-black focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 ${combinedClass}`}
    >
      {children}
    </select>
  );
}
export function SelectTrigger({ children }: any) { return <>{children}</>; }
export function SelectValue({ children }: any) { return <></>; }
export function SelectContent({ children }: any) { return <>{children}</>; }
export function SelectItem({ value, children }: any) { return <option value={value}>{children}</option>; }