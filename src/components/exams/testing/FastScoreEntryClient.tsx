"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bolt,
  CheckCircle2,
  Hash,
  Search,
  AlertCircle,
  BookOpen,
  Car,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { getExamSchedules } from "@/actions/exam-schedules.actions";
import { isApprovedStatus, parseNdshSubjects } from "@/lib/testing-utils";

type SectionType = "LT" | "HINH" | "DUONG";

interface HistoryEntry {
  cccd: string;
  name: string;
  sbd: string;
  hang: string;
  scores: {
    LT?: { score: string; result: string } | null;
    HINH?: { score: string; result: string } | null;
    DUONG?: { score: string; result: string } | null;
  };
}

function resToChar(res?: string): string {
  if (res === "Đạt") return "D";
  if (res === "Trượt") return "T";
  if (res === "Vắng") return "V";
  return "";
}

export function FastScoreEntryClient() {
  const [schedules, setSchedules] = useState<any[]>([]);
  const [selectedExamDate, setSelectedExamDate] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const [currentStudent, setCurrentStudent] = useState<any | null>(null);
  const [numericMode, setNumericMode] = useState(false);
  const [fatalLt, setFatalLt] = useState(false);

  const [ltScore, setLtScore] = useState("");
  const [ltResult, setLtResult] = useState("");
  const [hinhScore, setHinhScore] = useState("");
  const [hinhResult, setHinhResult] = useState("");
  const [duongScore, setDuongScore] = useState("");
  const [duongResult, setDuongResult] = useState("");

  const [flashSection, setFlashSection] = useState<SectionType | null>(null);
  const [historyList, setHistoryList] = useState<HistoryEntry[]>([]);
  const [historySearch, setHistorySearch] = useState("");

  const searchInputRef = useRef<HTMLInputElement>(null);
  const ltInputRef = useRef<HTMLInputElement>(null);
  const hinhInputRef = useRef<HTMLInputElement>(null);
  const duongInputRef = useRef<HTMLInputElement>(null);

  const loadHistory = useCallback(async (examDate?: string) => {
    try {
      const params = new URLSearchParams({ history: "1" });
      if (examDate) params.set("examDate", examDate);
      const res = await fetch(`/api/testing/scores?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.success && Array.isArray(data.history)) {
        const mapped: HistoryEntry[] = data.history.map((s: any) => ({
          cccd: s.cccd,
          name: s.name,
          sbd: s.sbd || s.stt,
          hang: s.hang,
          scores: {
            LT:
              s.score_lt || s.result_lt
                ? { score: s.score_lt || resToChar(s.result_lt), result: s.result_lt }
                : null,
            HINH:
              s.score_hinh || s.result_hinh
                ? { score: s.score_hinh || resToChar(s.result_hinh), result: s.result_hinh }
                : null,
            DUONG:
              s.score_duong || s.result_duong
                ? { score: s.score_duong || resToChar(s.result_duong), result: s.result_duong }
                : null,
          },
        }));
        setHistoryList(mapped);
      }
    } catch (e) {
      console.error("Failed loading score history:", e);
    }
  }, []);

  useEffect(() => {
    getExamSchedules("SH").then((res) => {
      if (res.success && res.data) {
        setSchedules(res.data);
      }
    });
    loadHistory();
    searchInputRef.current?.focus();
  }, [loadHistory]);

  useEffect(() => {
    loadHistory(selectedExamDate || undefined);
  }, [selectedExamDate, loadHistory]);

  const subjects = useMemo(() => {
    if (!currentStudent) {
      return { hasLT: false, hasHinh: false, hasDuong: false };
    }
    const p = parseNdshSubjects(currentStudent.ndsh || currentStudent.loai, currentStudent.hang);
    return { hasLT: p.hasLT, hasHinh: p.hasHinh, hasDuong: p.hasDuong };
  }, [currentStudent]);

  const searchStudent = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? searchQuery).trim();
    if (!q) return;

    setSearching(true);
    setErrorMsg("");
    try {
      const params = new URLSearchParams({ q });
      if (selectedExamDate) params.set("examDate", selectedExamDate);
      const res = await fetch(`/api/testing/scores?${params.toString()}`, { cache: "no-store" });
      const data = await res.json();

      if (!res.ok || !data.success) {
        setCurrentStudent(null);
        setErrorMsg(data.error || "Không tìm thấy học viên");
        return;
      }

      const st = data.student;
      setCurrentStudent(st);
      setFatalLt(false);
      setLtScore(st.score_lt || resToChar(st.result_lt));
      setLtResult(st.result_lt || "");
      setHinhScore(st.score_hinh || resToChar(st.result_hinh));
      setHinhResult(st.result_hinh || "");
      setDuongScore(st.score_duong || resToChar(st.result_duong));
      setDuongResult(st.result_duong || "");

      const p = parseNdshSubjects(st.ndsh || st.loai, st.hang);
      setTimeout(() => {
        if (p.hasLT && !st.score_lt && !st.result_lt) {
          ltInputRef.current?.focus();
        } else if (p.hasHinh && !st.score_hinh && !st.result_hinh) {
          hinhInputRef.current?.focus();
        } else if (p.hasDuong && !st.score_duong && !st.result_duong) {
          duongInputRef.current?.focus();
        } else {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }
      }, 30);
    } catch {
      setErrorMsg("Lỗi kết nối máy chủ");
    } finally {
      setSearching(false);
    }
  };

  const evaluateNumericScore = (section: SectionType, rawVal: string, isFatal: boolean) => {
    if (!rawVal.trim()) return { score: "", result: "" };
    const num = parseFloat(rawVal);
    if (Number.isNaN(num)) return { score: rawVal, result: "" };

    if (section === "LT") {
      const h = (currentStudent?.hang || "").toUpperCase();
      let minScore = 27;
      let maxScore = 30;
      if (h.includes("C1")) {
        minScore = 32;
        maxScore = 35;
      } else if (h.includes("C")) {
        minScore = 36;
        maxScore = 40;
      } else if (h.includes("D") || h.includes("E") || h.includes("F")) {
        minScore = 41;
        maxScore = 45;
      }
      const capped = Math.min(num, maxScore);
      const passed = !isFatal && capped >= minScore;
      return { score: String(capped), result: passed ? "Đạt" : "Trượt" };
    }

    const capped = Math.min(num, 100);
    return { score: String(capped), result: capped >= 80 ? "Đạt" : "Trượt" };
  };

  const pushToHistory = (student: any, section: SectionType, score: string, result: string) => {
    setHistoryList((prev) => {
      const existingIdx = prev.findIndex((h) => h.cccd === student.cccd);
      const next = [...prev];
      let entry: HistoryEntry;
      if (existingIdx > -1) {
        entry = { ...next.splice(existingIdx, 1)[0] };
        entry.scores = { ...entry.scores };
      } else {
        entry = {
          cccd: student.cccd,
          name: student.name,
          sbd: student.sbd || student.stt,
          hang: student.hang,
          scores: {},
        };
      }
      entry.scores[section] = { score: score || resToChar(result), result };
      return [entry, ...next].slice(0, 50);
    });
  };

  const saveScore = async (section: SectionType, overrideScore?: string, overrideResult?: string) => {
    if (!currentStudent) return;

    const score =
      overrideScore !== undefined
        ? overrideScore
        : section === "LT"
        ? ltScore
        : section === "HINH"
        ? hinhScore
        : duongScore;

    const result =
      overrideResult !== undefined
        ? overrideResult
        : section === "LT"
        ? ltResult
        : section === "HINH"
        ? hinhResult
        : duongResult;

    if (!result) return;

    try {
      const res = await fetch("/api/testing/scores", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cccd: currentStudent.cccd,
          section,
          score,
          result,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || "Lỗi lưu điểm");
        return;
      }

      setFlashSection(section);
      setTimeout(() => setFlashSection(null), 550);

      setCurrentStudent((prev: any) =>
        prev
          ? {
              ...prev,
              [`score_${section.toLowerCase()}`]: score,
              [`result_${section.toLowerCase()}`]: result,
              kq_final: data.kq_final,
            }
          : prev
      );

      pushToHistory(currentStudent, section, score, result);

      // Auto-advance focus to next enabled section or back to searchInput
      setTimeout(() => {
        if (section === "LT") {
          if (subjects.hasHinh) hinhInputRef.current?.focus();
          else if (subjects.hasDuong) duongInputRef.current?.focus();
          else {
            searchInputRef.current?.focus();
            searchInputRef.current?.select();
          }
        } else if (section === "HINH") {
          if (subjects.hasDuong) duongInputRef.current?.focus();
          else {
            searchInputRef.current?.focus();
            searchInputRef.current?.select();
          }
        } else {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }
      }, 20);
    } catch {
      setErrorMsg("Lỗi kết nối khi lưu điểm");
    }
  };

  const applyQuickResult = (section: SectionType, val: "Đạt" | "Trượt" | "Vắng") => {
    const ch = resToChar(val);
    if (section === "LT") {
      setLtScore(ch);
      setLtResult(val);
    } else if (section === "HINH") {
      setHinhScore(ch);
      setHinhResult(val);
    } else {
      setDuongScore(ch);
      setDuongResult(val);
    }
    void saveScore(section, ch, val);
  };

  const handleFastKeyDown = (section: SectionType, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (numericMode) {
      if (e.key === "Enter") {
        e.preventDefault();
        void saveScore(section);
      }
      return;
    }

    if (e.key === "1" || e.key.toUpperCase() === "D") {
      e.preventDefault();
      applyQuickResult(section, "Đạt");
    } else if (e.key === "2" || e.key.toUpperCase() === "T") {
      e.preventDefault();
      applyQuickResult(section, "Trượt");
    } else if (e.key === "3" || e.key.toUpperCase() === "V") {
      e.preventDefault();
      applyQuickResult(section, "Vắng");
    } else if (e.key === "Enter") {
      e.preventDefault();
      void saveScore(section);
    } else if (e.key !== "Tab" && e.key !== "Backspace" && e.key !== "Delete") {
      e.preventDefault();
    }
  };

  // History Hang Counts + Filter
  const historySummary = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const h of historyList) {
      let hang = (h.hang || "Khác").toUpperCase();
      if (hang.startsWith("A1")) hang = "A1";
      else if (hang.startsWith("A")) hang = "A";
      else if (hang.includes("B")) hang = "B";
      else if (hang.includes("C1")) hang = "C1";
      else if (hang.includes("C")) hang = "C";
      else if (hang.includes("D") || hang.includes("E") || hang.includes("F")) hang = "D,E,F";
      counts[hang] = (counts[hang] || 0) + 1;
    }
    return Object.entries(counts)
      .map(([k, v]) => `${k}: ${v}`)
      .join(" | ");
  }, [historyList]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return historyList;
    return historyList.filter(
      (h) =>
        (h.name || "").toLowerCase().includes(q) ||
        (h.sbd || "").toLowerCase().includes(q) ||
        (h.cccd || "").toLowerCase().includes(q)
    );
  }, [historyList, historySearch]);

  const renderSectionCard = (
    section: SectionType,
    title: string,
    enabled: boolean,
    scoreVal: string,
    setScoreVal: (v: string) => void,
    resVal: string,
    setResVal: (v: string) => void,
    inputRef: React.RefObject<HTMLInputElement | null>
  ) => {
    const isPassed = resVal === "Đạt";
    const isFlashing = flashSection === section;

    return (
      <div
        className={`flex-1 rounded-xl border p-5 flex flex-col gap-3 transition-all ${
          !enabled
            ? "opacity-40 pointer-events-none bg-slate-100 border-slate-200"
            : isFlashing
            ? "bg-emerald-100 border-emerald-400 shadow-md"
            : isPassed
            ? "bg-emerald-50/40 border-emerald-200 shadow-sm"
            : "bg-white border-slate-200 shadow-sm"
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <h3 className="font-extrabold text-indigo-900 text-sm sm:text-base">{title}</h3>
          {!enabled ? (
            <span className="text-[11px] font-bold text-slate-400 uppercase">Miễn thi</span>
          ) : resVal ? (
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded ${
                resVal === "Đạt"
                  ? "bg-emerald-100 text-emerald-700"
                  : resVal === "Vắng"
                  ? "bg-amber-100 text-amber-700"
                  : "bg-rose-100 text-rose-700"
              }`}
            >
              {resVal}
            </span>
          ) : null}
        </div>

        <input
          ref={inputRef}
          type="text"
          disabled={!enabled}
          value={scoreVal}
          onKeyDown={(e) => handleFastKeyDown(section, e)}
          onChange={(e) => {
            const v = e.target.value;
            setScoreVal(v);
            if (numericMode) {
              const ev = evaluateNumericScore(section, v, section === "LT" ? fatalLt : false);
              setResVal(ev.result);
            }
          }}
          placeholder={numericMode ? "Nhập điểm số rồi Enter..." : "1=Đạt, 2=Trượt, 3=Vắng"}
          className="w-full h-12 px-3 rounded-lg border border-slate-300 text-center text-lg font-extrabold text-indigo-800 focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white"
        />

        {numericMode && section === "LT" && (
          <label className="flex items-center justify-center gap-2 text-xs font-semibold text-rose-700 cursor-pointer">
            <input
              type="checkbox"
              checked={fatalLt}
              onChange={(e) => {
                const checked = e.target.checked;
                setFatalLt(checked);
                const ev = evaluateNumericScore("LT", ltScore, checked);
                setLtResult(ev.result);
              }}
            />
            Sai câu điểm liệt
          </label>
        )}

        <div className="grid grid-cols-3 gap-2 pt-1">
          <button
            type="button"
            disabled={!enabled}
            onClick={() => applyQuickResult(section, "Đạt")}
            className={`py-3 rounded-lg border font-extrabold text-lg transition-all ${
              resVal === "Đạt"
                ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                : "bg-white text-slate-700 border-slate-300 hover:bg-emerald-50 hover:border-emerald-300"
            }`}
          >
            D
          </button>
          <button
            type="button"
            disabled={!enabled}
            onClick={() => applyQuickResult(section, "Trượt")}
            className={`py-3 rounded-lg border font-extrabold text-lg transition-all ${
              resVal === "Trượt"
                ? "bg-rose-600 text-white border-rose-600 shadow-sm"
                : "bg-white text-slate-700 border-slate-300 hover:bg-rose-50 hover:border-rose-300"
            }`}
          >
            T
          </button>
          <button
            type="button"
            disabled={!enabled}
            onClick={() => applyQuickResult(section, "Vắng")}
            className={`py-3 rounded-lg border font-extrabold text-lg transition-all ${
              resVal === "Vắng"
                ? "bg-amber-500 text-white border-amber-500 shadow-sm"
                : "bg-white text-slate-700 border-slate-300 hover:bg-amber-50 hover:border-amber-300"
            }`}
          >
            V
          </button>
        </div>

        <Button
          type="button"
          disabled={!enabled || !resVal}
          onClick={() => saveScore(section)}
          className="w-full mt-auto bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
        >
          LƯU ĐIỂM (Enter)
        </Button>
      </div>
    );
  };

  return (
    <div className="flex flex-col lg:flex-row gap-4 items-start min-w-0">
      {/* Left Sidebar: Recent Score History */}
      <aside className="w-full lg:w-80 bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col max-h-[420px] lg:max-h-[calc(100vh-7rem)] overflow-hidden shrink-0">
        <div className="p-4 bg-slate-50/70 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <Hash className="w-4 h-4" />
            </div>
            <h4 className="font-extrabold text-slate-900 text-sm">Học viên đã nhập điểm</h4>
          </div>
          <div className="text-xs font-bold text-indigo-600 mt-1.5">
            Đã nhập ({historyList.length}){historySummary ? `: ${historySummary}` : ""}
          </div>
        </div>

        <div className="p-2.5 border-b border-slate-200 bg-white">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Tìm trong lịch sử theo SBD, Tên..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-2 bg-white">
          {filteredHistory.length === 0 ? (
            <div className="text-center text-slate-400 text-xs py-10">Chưa có học viên nào được nhập điểm</div>
          ) : (
            filteredHistory.map((h) => (
              <div
                key={h.cccd}
                onClick={() => {
                  setSearchQuery(h.cccd);
                  void searchStudent(h.cccd);
                }}
                className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/50 hover:bg-indigo-50/40 hover:border-indigo-300 cursor-pointer transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-bold text-slate-800 text-xs leading-snug">
                    {h.name} <span className="text-slate-500 font-semibold whitespace-nowrap">[Hạng {h.hang || "?"}]</span>
                  </div>
                  <span className="inline-flex items-center gap-0.5 text-xs font-extrabold text-indigo-700 shrink-0 whitespace-nowrap">
                    <Hash className="w-3 h-3" />
                    {h.sbd}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {(["LT", "HINH", "DUONG"] as SectionType[]).map((sec) => {
                    const entry = h.scores[sec];
                    if (!entry) return null;
                    const badgeClass =
                      entry.result === "Đạt"
                        ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                        : entry.result === "Trượt"
                        ? "bg-rose-100 text-rose-800 border-rose-200"
                        : "bg-amber-100 text-amber-800 border-amber-200";
                    return (
                      <span
                        key={sec}
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-bold whitespace-nowrap ${badgeClass}`}
                      >
                        {sec === "LT" ? <BookOpen className="w-3 h-3" /> : <Car className="w-3 h-3" />}
                        {sec}: {entry.score || resToChar(entry.result)}
                      </span>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 w-full flex flex-col gap-4 min-w-0">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden min-w-0">
          <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <Link href="/exams/testing/scores">
                <Button variant="outline" size="sm" className="gap-1.5 bg-white rounded-lg h-9">
                  <ArrowLeft className="w-4 h-4 shrink-0" /> Quay lại Quản lý Điểm
                </Button>
              </Link>
              <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2.5 leading-snug min-w-0">
                <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
                  <Bolt className="w-5 h-5" />
                </div>
                <span>Bàn Nhập Điểm Sát Hạch Nhanh</span>
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={selectedExamDate}
                onChange={(e) => setSelectedExamDate(e.target.value)}
                className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 max-w-full"
              >
                <option value="">Tất cả ngày thi</option>
                {schedules.map((s) => (
                  <option key={s.id} value={s.exam_date}>
                    {s.exam_date} - {s.title}
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer leading-snug">
                <input
                  type="checkbox"
                  checked={numericMode}
                  onChange={(e) => setNumericMode(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Nhập theo điểm số (tự quy đổi Đạt/Trượt)</span>
              </label>
            </div>
          </div>

          <div className="p-4 sm:p-5 bg-white space-y-5">
            {errorMsg && (
              <div className="flex items-center gap-2 px-4 py-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm font-bold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {errorMsg}
              </div>
            )}

            {/* Search Box */}
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end max-w-xl">
              <div className="flex-1 space-y-1.5 min-w-0">
                <label htmlFor="sbdSearchInput" className="block font-bold text-slate-700 text-sm">
                  Nhập SBD (hoặc STT / CCCD):
                </label>
                <div className="flex flex-wrap sm:flex-nowrap gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="sbdSearchInput"
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void searchStudent();
                        }
                      }}
                      placeholder="Gõ SBD rồi nhấn Enter..."
                      className="w-full h-10 pl-10 pr-4 rounded-lg border border-slate-200 bg-white text-sm sm:text-base font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    />
                  </div>
                  <Button
                    type="button"
                    onClick={() => searchStudent()}
                    disabled={searching}
                    className="w-full sm:w-auto h-10 px-5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-xs gap-2"
                  >
                    <Search className="w-4 h-4 shrink-0" />
                    {searching ? "Đang tìm..." : "Tìm Kiếm"}
                  </Button>
                </div>
              </div>
            </div>

            {/* Student Info Box */}
            {currentStudent && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2 text-base">
                  <p>
                    Họ tên: <span className="font-extrabold text-indigo-800 text-lg">{currentStudent.name}</span>
                  </p>
                  <p>
                    SBD / STT:{" "}
                    <span className="font-extrabold text-indigo-700 whitespace-nowrap">{currentStudent.sbd || currentStudent.stt}</span>
                  </p>
                  <p>
                    Hạng: <span className="font-extrabold text-indigo-700 whitespace-nowrap">{currentStudent.hang || "-"}</span>
                  </p>
                  <p>
                    Giáo viên: <span className="font-bold text-slate-700">{currentStudent.gv || "---"}</span>
                  </p>
                </div>

                <div className="space-y-2 text-base">
                  <p>
                    CCCD: <span className="font-extrabold font-mono text-indigo-700 whitespace-nowrap">{currentStudent.cccd}</span>
                  </p>
                  <p>
                    Nội dung SH:{" "}
                    <span className="font-extrabold text-rose-600">{currentStudent.loai || currentStudent.ndsh || "Đủ"}</span>
                  </p>
                  <p className="flex flex-wrap items-center gap-2">
                    Check-in:
                    {isApprovedStatus(currentStudent.ci_lt) || isApprovedStatus(currentStudent.ci_th) ? (
                      <>
                        {isApprovedStatus(currentStudent.ci_lt) && (
                          <span className="inline-flex items-center gap-1 text-emerald-600 font-bold text-sm whitespace-nowrap">
                            <CheckCircle2 className="w-4 h-4 shrink-0" /> LT ({currentStudent.time_lt || "OK"})
                          </span>
                        )}
                        {isApprovedStatus(currentStudent.ci_th) && (
                          <span className="inline-flex items-center gap-1 text-emerald-600 font-bold text-sm whitespace-nowrap">
                            <CheckCircle2 className="w-4 h-4 shrink-0" /> TH ({currentStudent.time_th || "OK"})
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-slate-400 italic text-sm">Chưa có check-in duyệt</span>
                    )}
                  </p>
                  <p>
                    Trường: <span className="font-bold text-slate-700">{currentStudent.school || "---"}</span>
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 3 Horizontal Score Entry Panels */}
        {currentStudent && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {renderSectionCard(
              "LT",
              "ĐIỂM LÝ THUYẾT",
              subjects.hasLT,
              ltScore,
              setLtScore,
              ltResult,
              setLtResult,
              ltInputRef
            )}
            {renderSectionCard(
              "HINH",
              "ĐIỂM THỰC HÀNH HÌNH",
              subjects.hasHinh,
              hinhScore,
              setHinhScore,
              hinhResult,
              setHinhResult,
              hinhInputRef
            )}
            {renderSectionCard(
              "DUONG",
              "ĐIỂM THỰC HÀNH ĐƯỜNG",
              subjects.hasDuong,
              duongScore,
              setDuongScore,
              duongResult,
              setDuongResult,
              duongInputRef
            )}
          </div>
        )}
      </main>
    </div>
  );
}

