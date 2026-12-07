"use client";

import React, { useEffect, useRef, useState } from "react";
import { Calendar } from "lucide-react";
import {
  autoMaskDmyDash,
  parseDateParts,
  toDmyDash,
  toDmySlash,
  toIsoYmd,
} from "@/lib/date-utils";

export interface DateInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    "type" | "value" | "onChange"
  > {
  value?: string | null;
  /**
   * Định dạng chuỗi phát ra trong event.target.value khi người dùng nhập xong:
   * - "iso" (yyyy-mm-dd): tương thích hoàn toàn với mọi state/API đang dùng <input type="date" />
   * - "dmy-dash" (dd-mm-yyyy): trả trực tiếp dd-mm-yyyy
   * - "dmy-slash" (dd/mm/yyyy): trả trực tiếp dd/mm/yyyy
   */
  outputFormat?: "iso" | "dmy-dash" | "dmy-slash";
  onChange?: (e: { target: { value: string; name?: string } }) => void;
  onValueChange?: (formattedValue: string) => void;
}

export function DateInput({
  value,
  outputFormat = "iso",
  onChange,
  onValueChange,
  onBlur,
  className = "",
  placeholder = "dd-mm-yyyy",
  disabled,
  readOnly,
  required,
  name,
  min,
  max,
  ...rest
}: DateInputProps) {
  const pickerRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState<string>(() => toDmyDash(value || "", true));

  useEffect(() => {
    const incomingDisplay = toDmyDash(value || "", true);
    setText((prev) => {
      // Không ghi đè khi người dùng đang gõ dở dang chưa đủ 10 ký tự và value ngoài đang rỗng
      if (!value && prev.length > 0 && prev.length < 10 && !parseDateParts(prev)) {
        return prev;
      }
      return incomingDisplay;
    });
  }, [value]);

  const formatForOutput = (rawInput: string): string | null => {
    const clean = rawInput.trim();
    if (!clean) return "";
    const parsed = parseDateParts(clean);
    if (!parsed) return null;
    if (outputFormat === "dmy-dash") {
      return `${parsed.dd}-${parsed.mm}-${parsed.yyyy}`;
    }
    if (outputFormat === "dmy-slash") {
      return `${parsed.dd}/${parsed.mm}/${parsed.yyyy}`;
    }
    return `${parsed.yyyy}-${parsed.mm}-${parsed.dd}`;
  };

  const emitValue = (outVal: string) => {
    onChange?.({ target: { value: outVal, name } });
    onValueChange?.(outVal);
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const masked = autoMaskDmyDash(e.target.value, text);
    setText(masked);

    if (!masked.trim()) {
      emitValue("");
      return;
    }

    // Khi gõ đủ dd-mm-yyyy hợp lệ (năm đủ 4 chữ số) -> phát giá trị ngay lập tức
    const parts = masked.split("-");
    if (parts.length === 3 && parts[2]?.length === 4) {
      const out = formatForOutput(masked);
      if (out !== null) {
        emitValue(out);
      }
    } else if (outputFormat !== "iso") {
      // Với ô text tự do (VD cho phép gõ năm sinh 4 số "1990"), cập nhật theo chuỗi đang gõ
      onChange?.({ target: { value: masked, name } });
      onValueChange?.(masked);
    }
  };

  const handleInputBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    const trimmed = text.trim();
    if (!trimmed) {
      setText("");
      emitValue("");
    } else {
      const parsed = parseDateParts(trimmed);
      if (parsed) {
        const normalizedDisplay = `${parsed.dd}-${parsed.mm}-${parsed.yyyy}`;
        setText(normalizedDisplay);
        const out =
          outputFormat === "dmy-dash"
            ? normalizedDisplay
            : outputFormat === "dmy-slash"
              ? toDmySlash(normalizedDisplay)
              : toIsoYmd(normalizedDisplay);
        emitValue(out);
      } else if (outputFormat === "iso") {
        // Khôi phục lại giá trị hợp lệ trước đó nếu gõ sai ngày trên ô bắt buộc kiểu ngày
        setText(toDmyDash(value || "", false));
      } else {
        emitValue(trimmed);
      }
    }
    onBlur?.(e);
  };

  const handleNativePickerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const isoVal = e.target.value; // yyyy-mm-dd
    if (!isoVal) {
      setText("");
      emitValue("");
      return;
    }
    const dmy = toDmyDash(isoVal, false);
    setText(dmy);
    const out = formatForOutput(isoVal);
    if (out !== null) {
      emitValue(out);
    }
  };

  const openNativePicker = () => {
    if (disabled || readOnly) return;
    const el = pickerRef.current;
    if (!el) return;
    try {
      if (typeof (el as any).showPicker === "function") {
        (el as any).showPicker();
      } else {
        el.focus();
        el.click();
      }
    } catch {
      el.focus();
    }
  };

  const isoForPicker = toIsoYmd(text || value || "", false);

  return (
    <div className="relative inline-flex items-center w-full min-w-0">
      <input
        {...rest}
        type="text"
        inputMode="numeric"
        name={name}
        value={text}
        onChange={handleTextChange}
        onBlur={handleInputBlur}
        placeholder={placeholder}
        disabled={disabled}
        readOnly={readOnly}
        required={required}
        autoComplete="off"
        className={`flex h-9 w-full min-w-0 max-w-full rounded-lg border border-slate-200/90 bg-white pl-3 pr-8 py-1.5 text-sm text-slate-900 tabular-nums shadow-[0_1px_2px_rgba(15,23,42,0.02)] placeholder:text-slate-400 hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/20 focus-visible:border-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 transition-all duration-150 ${className}`}
      />

      {!disabled && !readOnly && (
        <>
          <button
            type="button"
            tabIndex={-1}
            onClick={openNativePicker}
            title="Chọn ngày trên lịch (dd-mm-yyyy)"
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5" />
          </button>
          <input
            ref={pickerRef}
            type="date"
            tabIndex={-1}
            aria-hidden="true"
            value={isoForPicker}
            min={min ? toIsoYmd(String(min), true) : undefined}
            max={max ? toIsoYmd(String(max), true) : undefined}
            onChange={handleNativePickerChange}
            className="sr-only pointer-events-none w-0 h-0 opacity-0 absolute right-0 bottom-0"
          />
        </>
      )}
    </div>
  );
}
