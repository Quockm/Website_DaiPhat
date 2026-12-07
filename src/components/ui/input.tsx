"use client";

import * as React from "react";
import { DateInput } from "./date-input";

export function Input({ className, type, ...props }: any) {
  // Tự động chuẩn hóa mọi <Input type="date" /> trên toàn hệ thống sang định dạng hiển thị & nhập dd-mm-yyyy
  if (type === "date") {
    return (
      <DateInput
        className={className}
        outputFormat={props.outputFormat || "iso"}
        {...props}
      />
    );
  }

  return (
    <input
      type={type}
      className={`flex h-9 w-full min-w-0 max-w-full rounded-lg border border-slate-200/90 bg-white px-3 py-1.5 text-sm text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.02)] ring-offset-white file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-slate-400 hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/20 focus-visible:border-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 transition-all duration-150 ${className || ""}`}
      {...props}
    />
  );
}
