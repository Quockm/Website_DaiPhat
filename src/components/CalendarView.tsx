"use client";
import React from "react";

import { useState, useEffect, useRef } from "react";
import { X, Maximize, Minimize, CalendarDays } from "lucide-react";
import Link from "next/link";

type Course = {
  id: string;
  name: string;
  hangXe?: string;
  xe: number;
  hv: number;
  khaiGiang: string;
  beGiang: string;
  satHach: string;
  status: string;
  type: string;
  lt: { bd: string; kt: string };
  sh: { bd: string; kt: string };
  cb?: { bd: string; kt: string };
  dat?: { bd: string; kt: string };
};

export default function CalendarView({
  initialCourses,
  initialSchedules = [],
  initialDats = [],
  initialPracticeDays = [],
  selectedCenter = 'Đại Phát',
  currentCapacity = 0,
  currentMotoCapacity = 0
}: {
  initialCourses: Course[],
  initialSchedules?: any[],
  initialDats?: any[],
  initialPracticeDays?: any[],
  selectedCenter?: string,
  currentCapacity?: number,
  currentMotoCapacity?: number
}) {
  const [viewDate, setViewDate] = useState(new Date());
  const [selectedEvent, setSelectedEvent] = useState<{ course?: Course, schedule?: any, phase: string } | null>(null);
  
  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const maxCapacity = selectedCenter === 'Tiến Thành' ? 1000 : 1000;
  const maxMotoCapacity = selectedCenter === 'Tiến Thành' ? 500 : 726;
  
  const capacityPercentage = Math.round((currentCapacity / maxCapacity) * 100);
  const capacityMotoPercentage = Math.round((currentMotoCapacity / maxMotoCapacity) * 100);

  useEffect(() => {
    
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);
  
  const currentMonth = viewDate.getMonth();
  const currentYear = viewDate.getFullYear();
  
  const handlePrevMonth = () => setViewDate(new Date(currentYear, currentMonth - 1, 1));
  const handleNextMonth = () => setViewDate(new Date(currentYear, currentMonth + 1, 1));
  const handleToday = () => setViewDate(new Date());

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen().catch(err => {
        console.error(`Error attempting to enable fullscreen: ${err.message}`);
      });
    } else {
      document.exitFullscreen();
    }
  };

  // Calendar logic
  const firstDayOfMonth = new Date(currentYear, currentMonth, 1).getDay(); // 0 = Sunday
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const today = new Date();
  
  const parseDate = (dateStr: string | undefined) => {
    if (!dateStr || dateStr === '-') return null;
    const normalized = dateStr.replace(/-/g, '/');
    const parts = normalized.split('/');
    
    if (parts.length === 3) {
      if (parts[0].length === 4) {
        // YYYY/MM/DD
        return new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
      }
      // DD/MM/YYYY
      return new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]));
    }
    
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) return d;
    return null;
  };

  const getStatusColor = (status: string) => {
    const s = status?.toLowerCase() || '';
    if (s.includes('chờ') || s.includes('sắp')) return 'bg-amber-100 text-amber-800 border-amber-300';
    if (s.includes('đang') || s.includes('đào tạo') || s.includes('học')) return 'bg-blue-100 text-blue-800 border-blue-300';
    if (s.includes('thi') || s.includes('sát hạch')) return 'bg-purple-100 text-purple-800 border-purple-300';
    if (s.includes('bế giảng') || s.includes('xong')) return 'bg-slate-100 text-slate-800 border-slate-300';
    return 'bg-slate-100 text-slate-800 border-slate-300';
  };

  const getEventsForDay = (day: number) => {
    const currentLoopDate = new Date(currentYear, currentMonth, day).getTime();
    let events: { course?: Course; schedule?: any; phase: string; color: string; statusText?: string }[] = [];

    // Process standalone exam schedules
    initialSchedules.forEach(sc => {
      const examTime = parseDate(sc.exam_date)?.getTime();
      if (examTime === currentLoopDate) {
        if (sc.type === 'KT_XE') {
          events.push({
            schedule: sc,
            phase: sc.title || 'Lịch Kiểm Tra Xe',
            color: 'bg-amber-500 text-white border-amber-600 shadow-md ring-2 ring-amber-300 ring-offset-1',
            statusText: sc.location ? `KIỂM TRA XE • ${sc.location}` : 'KIỂM TRA XE'
          });
        } else if (sc.type === 'TAP_XE') {
          events.push({
            schedule: sc,
            phase: sc.title || 'Lịch Tập Xe',
            color: 'bg-cyan-600 text-white border-cyan-700 shadow-md ring-2 ring-cyan-300 ring-offset-1',
            statusText: sc.location ? `TẬP XE • ${sc.location}` : 'LỊCH TẬP XE'
          });
        } else {
          const isTN = sc.type === 'TN';
          events.push({
            schedule: sc,
            phase: sc.title || (isTN ? 'Kỳ thi Tốt Nghiệp' : 'Kỳ thi Sát Hạch'),
            color: isTN 
              ? 'bg-indigo-600 text-white border-indigo-700 shadow-md ring-2 ring-indigo-400 ring-offset-1' 
              : 'bg-rose-600 text-white border-rose-700 shadow-md ring-2 ring-rose-400 ring-offset-1',
            statusText: isTN ? 'LỊCH THI TN' : 'LỊCH THI SH'
          });
        }
      }
    });

    // Process DAT schedules
    initialDats.forEach(dat => {
      const datTime = parseDate(dat.NgayNhan)?.getTime();
      if (datTime === currentLoopDate) {
        events.push({
          schedule: { id: `dat-${dat.Id}`, type: 'DAT', title: `Bàn giao DAT (${dat.SoLuong})` },
          phase: `Bàn giao DAT (${dat.SoLuong})`,
          color: 'bg-teal-500 text-white border-teal-600 shadow-md ring-2 ring-teal-300 ring-offset-1',
          statusText: dat.NguoiNhan ? `Giao cho: ${dat.NguoiNhan}` : 'Nhận DAT'
        });
      }
    });

    // Process practice days (Lịch tập xe - Sát hạch)
    initialPracticeDays.forEach(pd => {
      const pdTime = parseDate(pd.practice_date)?.getTime();
      if (pdTime === currentLoopDate) {
        events.push({
          schedule: { id: `practice-${pd.id}`, type: 'TẬP XE', title: `Tập xe — ${pd.ten_san}`, location: pd.dia_diem || pd.ten_san },
          phase: `Tập xe — ${pd.ten_san}`,
          color: 'bg-cyan-600 text-white border-cyan-700 shadow-md ring-2 ring-cyan-300 ring-offset-1',
          statusText: `${pd.start_hour}H-${pd.end_hour}H`
        });
      }
    });

    // Process course milestones
    initialCourses.forEach(course => {
      const kg = parseDate(course.khaiGiang)?.getTime();
      const bg = parseDate(course.beGiang)?.getTime();
      const thi = parseDate(course.satHach)?.getTime();
      const tn = parseDate((course as any).totNghiep)?.getTime();
      
      const isMoto = course.type === 'MOTO' || course.hangXe === 'A1' || course.hangXe === 'A';
      const hasDetailedPhases = !isMoto && course.lt?.bd && course.lt.bd !== '-';
      
      let dayPhases: { text: string; type: string }[] = [];

      if (kg === currentLoopDate) {
        dayPhases.push({ text: 'Khai giảng', type: 'kg' });
      }

      if (bg === currentLoopDate) {
        if (course.status === 'Đã bế giảng' || !hasDetailedPhases) {
          dayPhases.push({ text: 'Bế giảng', type: 'bg' });
        }
      }

      // Không hiển thị lịch sát hạch từ thông tin khóa học ở đây nữa
      // (chỉ hiển thị từ initialSchedules)
      // if (thi === currentLoopDate) {
      //   dayPhases.push({ text: 'Sát hạch', type: 'thi' });
      // }

      if (tn === currentLoopDate) {
        dayPhases.push({ text: 'Tốt nghiệp', type: 'tn' });
      }

      if (hasDetailedPhases) {
        const ltBd = parseDate(course.lt?.bd)?.getTime();
        const ltKt = parseDate(course.lt?.kt)?.getTime();
        const shBd = parseDate(course.sh?.bd)?.getTime();
        const shKt = parseDate(course.sh?.kt)?.getTime();
        const cbBd = parseDate(course.cb?.bd)?.getTime();
        const cbKt = parseDate(course.cb?.kt)?.getTime();
        const datBd = parseDate(course.dat?.bd)?.getTime();
        const datKt = parseDate(course.dat?.kt)?.getTime();

        if (ltBd === currentLoopDate) dayPhases.push({ text: 'Bắt đầu học LT', type: 'lt' });
        if (ltKt === currentLoopDate) dayPhases.push({ text: 'Kết thúc học LT', type: 'lt' });
        if (shBd === currentLoopDate) dayPhases.push({ text: 'Bắt đầu học SH', type: 'sh' });
        if (shKt === currentLoopDate) dayPhases.push({ text: 'Kết thúc học SH', type: 'sh' });
        if (cbBd === currentLoopDate) dayPhases.push({ text: 'Bắt đầu học CB', type: 'cb' });
        if (cbKt === currentLoopDate) dayPhases.push({ text: 'Kết thúc học CB', type: 'cb' });
        if (datBd === currentLoopDate) dayPhases.push({ text: 'Bắt đầu chạy DAT', type: 'dat' });
        if (datKt === currentLoopDate) dayPhases.push({ text: 'Kết thúc chạy DAT', type: 'dat' });
      }

      if (dayPhases.length > 0) {
        let phaseNames = dayPhases.map(p => p.text);
        const types = dayPhases.map(p => p.type);
        
        let statusText = '';
        const milestones = ['kg', 'bg', 'thi', 'tn'];
        for (const ms of milestones) {
          if (types.includes(ms)) {
            if (ms === 'kg') statusText = 'Khai giảng';
            if (ms === 'bg') statusText = 'Bế giảng';
            if (ms === 'thi') statusText = 'Sát hạch';
            if (ms === 'tn') statusText = 'Tốt nghiệp';
            break;
          }
        }
        
        if (types.length > 1) {
          const milestoneTexts = ['Khai giảng', 'Bế giảng', 'Sát hạch', 'Tốt nghiệp'];
          phaseNames = phaseNames.filter(name => !milestoneTexts.includes(name));
        }

        const combinedText = phaseNames.join(' + ');
        let color = 'bg-slate-100 text-slate-800 border-slate-300';
        
        if (types.includes('thi')) color = 'bg-red-100 text-red-800 border-red-300 ring-1 ring-red-400 shadow-sm';
        else if (types.includes('tn')) color = 'bg-indigo-100 text-indigo-800 border-indigo-300 ring-1 ring-indigo-400 shadow-sm';
        else if (types.includes('dat')) color = 'bg-purple-100 text-purple-800 border-purple-300';
        else if (types.includes('sh')) color = 'bg-emerald-100 text-emerald-800 border-emerald-300';
        else if (types.includes('cb')) color = 'bg-orange-100 text-orange-800 border-orange-300';
        else if (types.includes('lt')) color = 'bg-blue-100 text-blue-800 border-blue-300';
        else if (types.includes('kg')) color = 'bg-amber-100 text-amber-800 border-amber-300 ring-2 ring-amber-400 shadow-sm';
        else if (types.includes('bg')) color = 'bg-slate-100 text-slate-500 border-slate-300 opacity-70 border-dashed border-2';

        events.push({ course, phase: combinedText, color, statusText });
      }
    });

    return events;
  };

  const daysOfWeek = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const gridCells: React.ReactElement[] = [];
  
  // Empty cells for days before the 1st
  for (let i = 0; i < firstDayOfMonth; i++) {
    gridCells.push(<div key={`empty-${i}`} className="min-h-[4.5rem] min-w-0 overflow-hidden bg-slate-50 border border-slate-200"></div>);
  }
  
  // Actual days
  for (let d = 1; d <= daysInMonth; d++) {
    const isToday = today.getDate() === d && today.getMonth() === currentMonth && today.getFullYear() === currentYear;
    const events = getEventsForDay(d);
    
    gridCells.push(
      <div key={`day-${d}`} className={`min-h-[4.5rem] md:min-h-[8rem] min-w-0 overflow-hidden border p-1 flex flex-col relative ${isToday ? 'bg-red-50/50 border-red-500 shadow-[inset_0_0_10px_rgba(239,68,68,0.2)]' : 'bg-white border-slate-200'}`}>
        <div className={`text-right text-xs font-bold px-0.5 ${isToday ? 'text-red-600 flex items-center justify-between gap-1' : 'text-slate-600'}`}>
          {isToday && <span className="hidden md:inline text-[10px] uppercase tracking-wider text-red-600 font-black bg-red-100 px-1 py-0.5 rounded border border-red-200">Hôm nay</span>}
          <span className={isToday ? "bg-red-600 text-white rounded-full w-5 h-5 inline-flex items-center justify-center text-[11px] shadow-sm ml-auto" : ""}>
            {d}
          </span>
        </div>
        <div className="flex flex-col gap-0.5 mt-0.5 min-w-0">
          {events.map((evt, idx) => {
            const title = evt.course
              ? `${evt.course.hangXe || evt.course.type} ${evt.course.id}${evt.phase ? ` — ${evt.phase}` : ''}${evt.statusText ? ` — ${evt.statusText}` : ''}`
              : `${evt.schedule?.title || evt.phase}${evt.statusText ? ` — ${evt.statusText}` : ''}`;
            const name = evt.course ? evt.course.id : (evt.schedule?.title || evt.phase);
            const isMilestoneOnly = ['Khai giảng', 'Bế giảng', 'Sát hạch', 'Tốt nghiệp'].includes(evt.phase);

            return (
            <div 
              key={evt.schedule ? `sched-${evt.schedule.id}-${idx}` : `${evt.course?.id}-${evt.phase}-${idx}`} 
              onClick={() => { if(evt.course || evt.schedule) setSelectedEvent({course: evt.course, schedule: evt.schedule, phase: evt.phase}) }}
              className={`min-w-0 overflow-hidden px-1 py-0.5 md:p-1.5 rounded ${evt.course || evt.schedule ? 'cursor-pointer' : 'cursor-default'} ${evt.color} border ${evt.schedule ? 'border-transparent' : 'border-black/10'}`}
              title={title}
            >
              <div className="flex md:hidden items-center gap-1 min-w-0">
                {evt.course && (
                  <span className="bg-white/90 text-slate-900 px-1 rounded text-[10px] leading-4 font-black uppercase shrink-0 border border-black/10">
                    {evt.course.hangXe || evt.course.type}
                  </span>
                )}
                {evt.schedule && (
                  <span className="bg-white/20 text-white px-1 rounded text-[10px] leading-4 font-black uppercase shrink-0 border border-white/30">
                    {evt.schedule.type}
                  </span>
                )}
                <span className={`truncate font-bold text-[11px] leading-4 min-w-0 flex-1 ${evt.schedule ? 'text-white' : 'text-slate-900'}`}>
                  {name}
                </span>
              </div>

              <div className="hidden md:flex flex-col gap-0.5 min-w-0">
                <div className="flex items-start gap-1 min-w-0">
                  {evt.course && (
                    <span className="bg-white/90 text-slate-900 px-1 py-0.5 rounded text-xs font-black uppercase shrink-0 border border-black/10">
                      {evt.course.hangXe || evt.course.type}
                    </span>
                  )}
                  {evt.schedule && (
                    <span className="bg-white/20 text-white px-1 py-0.5 rounded text-xs font-black uppercase shrink-0 border border-white/30">
                      {evt.schedule.type}
                    </span>
                  )}
                  <span className={`font-bold text-xs leading-snug break-words min-w-0 flex-1 ${evt.schedule ? 'text-white' : 'text-slate-900'}`}>
                    {name}
                  </span>
                </div>
                {!isMilestoneOnly && evt.phase && !evt.schedule && (
                  <span className="text-xs leading-snug font-bold break-words text-slate-800">
                    {evt.phase}
                  </span>
                )}
                {evt.statusText && (
                  <span className={`text-xs leading-snug font-bold break-words ${evt.schedule ? 'text-white' : 'text-slate-800'}`}>
                    {evt.schedule ? evt.statusText : `- ${evt.statusText}`}
                  </span>
                )}
              </div>
            </div>
          )})}
        </div>
      </div>
    );
  }

  // Fill the rest of the grid to complete the last row
  const totalCells = gridCells.length;
  const cellsToAdd = (7 - (totalCells % 7)) % 7;
  for (let i = 0; i < cellsToAdd; i++) {
    gridCells.push(<div key={`empty-end-${i}`} className="min-h-[4.5rem] min-w-0 overflow-hidden bg-slate-50 border border-slate-200"></div>);
  }

  return (
    <div ref={containerRef} className={`space-y-5 ${isFullscreen ? 'p-6 bg-slate-50 h-screen overflow-y-auto' : ''}`}>
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/calendar?center=Đại Phát" className={`px-4 py-2 text-sm font-bold rounded-lg transition-colors border ${selectedCenter === 'Đại Phát' ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
            Đại Phát
          </Link>
          <Link href="/calendar?center=Tiến Thành" className={`px-4 py-2 text-sm font-bold rounded-lg transition-colors border ${selectedCenter === 'Tiến Thành' ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
            Tiến Thành
          </Link>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="flex items-center justify-between sm:justify-center gap-1.5 bg-slate-50 p-1.5 rounded-lg border border-slate-200 flex-1 sm:flex-none">
            <button onClick={handlePrevMonth} className="px-3 py-1.5 rounded-md hover:bg-white text-slate-600 font-bold transition-colors cursor-pointer">&larr;</button>
            <div 
              className="relative flex items-center justify-center w-36 sm:w-40 h-9 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
              onClick={(e) => {
                const input = e.currentTarget.querySelector('input');
                if (input && typeof input.showPicker === 'function') {
                  try {
                    input.showPicker();
                  } catch (err) {}
                }
              }}
            >
              <span className="pointer-events-none font-extrabold text-slate-900 text-sm sm:text-base whitespace-nowrap">
                Tháng {currentMonth + 1}/{currentYear}
              </span>
              <input 
                type="month" 
                className="absolute w-0 h-0 opacity-0 overflow-hidden"
                value={`${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`}
                onChange={(e) => {
                  if (e.target.value) {
                    const [year, month] = e.target.value.split('-');
                    setViewDate(new Date(parseInt(year), parseInt(month) - 1, 1));
                  }
                }}
              />
            </div>
            <button onClick={handleNextMonth} className="px-3 py-1.5 rounded-md hover:bg-white text-slate-600 font-bold transition-colors cursor-pointer">&rarr;</button>
            <button onClick={handleToday} className="hidden sm:block px-3 py-1.5 rounded-md bg-white hover:bg-indigo-50 text-indigo-600 font-bold transition-colors text-xs border border-indigo-100 ml-0.5 cursor-pointer whitespace-nowrap">
              Hôm nay
            </button>
          </div>
            
          <button 
            onClick={toggleFullscreen}
            className="p-2.5 bg-white rounded-lg border border-slate-200 shadow-2xs hover:bg-slate-50 text-slate-700 transition-colors shrink-0 cursor-pointer"
            title="Toàn màn hình"
          >
            {isFullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="w-full min-w-0">
          <div className="grid grid-cols-7 bg-slate-50 border-b border-slate-200">
            {daysOfWeek.map((day, i) => (
              <div key={day} className={`py-2 text-center text-xs font-bold text-slate-600 uppercase tracking-wider ${i === 0 || i === 6 ? 'text-indigo-600 bg-indigo-50/50' : ''}`}>
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 w-full min-w-0 bg-slate-200 gap-px">
            {gridCells}
          </div>
        </div>
      </div>

      <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 flex flex-col sm:flex-row gap-4 items-center justify-center text-sm flex-wrap">
        <span className="font-bold text-slate-700 mr-2">Màu sắc tiến trình:</span>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded bg-amber-100 border border-amber-300"></div>
          <span className="text-slate-600 font-medium">Khai giảng</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded bg-blue-100 border border-blue-300"></div>
          <span className="text-slate-600 font-medium">Lý thuyết</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded bg-orange-100 border border-orange-300"></div>
          <span className="text-slate-600 font-medium">Cabin</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded bg-emerald-100 border border-emerald-300"></div>
          <span className="text-slate-600 font-medium">Sa Hình (TH)</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded bg-purple-100 border border-purple-300"></div>
          <span className="text-slate-600 font-medium">DAT</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded bg-red-100 border border-red-300"></div>
          <span className="text-slate-600 font-medium">Sát hạch</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded bg-cyan-600 border border-cyan-700"></div>
          <span className="text-slate-600 font-medium">Tập xe (Sát hạch)</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded bg-slate-100 border-2 border-dashed border-slate-300"></div>
          <span className="text-slate-600 font-medium">Bế giảng</span>
        </div>
      </div>

      {/* Course Detail Modal */}
      {selectedEvent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setSelectedEvent(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <CalendarDays className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-bold text-slate-800 truncate">Chi tiết sự kiện</h3>
              </div>
              <button 
                onClick={() => setSelectedEvent(null)}
                aria-label="Đóng"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-6 bg-white space-y-4">
              <div className="flex items-center gap-3">
                <span className={`px-3 py-1 rounded-md font-bold text-xs border whitespace-nowrap ${selectedEvent.course ? 'bg-indigo-100 text-indigo-800 border-indigo-200' : 'bg-rose-100 text-rose-800 border-rose-200'}`}>
                  {selectedEvent.course ? (selectedEvent.course.hangXe || selectedEvent.course.type) : (selectedEvent.schedule?.type || 'LỊCH')}
                </span>
                <h4 className="text-lg font-extrabold text-slate-800 min-w-0 break-words">
                  {selectedEvent.course ? selectedEvent.course.id : selectedEvent.schedule?.title}
                </h4>
              </div>
              
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div className="flex justify-between items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="text-slate-500 font-medium text-sm">Sự kiện trên lịch:</span>
                  <span className="font-bold text-slate-800 text-right">{selectedEvent.phase}</span>
                </div>
                
                {selectedEvent.course && (
                  <>
                    <div className="flex justify-between items-center gap-2 border-b border-slate-200 pb-2">
                      <span className="text-slate-500 font-medium text-sm">Trạng thái hiện tại:</span>
                      <span className="font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100 whitespace-nowrap text-xs">{selectedEvent.course.status}</span>
                    </div>
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-slate-500 font-medium text-sm">Số lượng Học viên:</span>
                      <span className="font-bold text-slate-800 whitespace-nowrap">{selectedEvent.course.hv} học viên</span>
                    </div>
                    {selectedEvent.course.type === 'OTO' && (
                      <div className="flex justify-between items-center gap-2 pt-2 border-t border-slate-200">
                        <span className="text-slate-500 font-medium text-sm">Số lượng Xe phân bổ:</span>
                        <span className="font-bold text-slate-800 whitespace-nowrap">{selectedEvent.course.xe} xe</span>
                      </div>
                    )}
                  </>
                )}

                {selectedEvent.schedule && !selectedEvent.course && (
                  <>
                    <div className="flex justify-between items-center gap-2 border-b border-slate-200 pb-2">
                      <span className="text-slate-500 font-medium text-sm">Sân Thi:</span>
                      <span className="font-bold text-indigo-700 text-right">{selectedEvent.schedule.location || 'Chưa cập nhật'}</span>
                    </div>
                    <div className="flex justify-between items-center gap-2 border-b border-slate-200 pb-2">
                      <span className="text-slate-500 font-medium text-sm">Số lượng HV dự kiến:</span>
                      <span className="font-bold text-slate-800 whitespace-nowrap">{selectedEvent.schedule.student_count ? `${selectedEvent.schedule.student_count} học viên` : 'Chưa cập nhật'}</span>
                    </div>
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-slate-500 font-medium text-sm">Loại lịch:</span>
                      <span className="font-bold text-slate-800 text-right">
                        {selectedEvent.schedule.type === 'DAT'
                          ? 'Bàn giao DAT'
                          : selectedEvent.schedule.type === 'TẬP XE' || selectedEvent.schedule.type === 'TAP_XE'
                          ? 'Lịch tập xe'
                          : selectedEvent.schedule.type === 'KT_XE'
                          ? 'Lịch kiểm tra xe'
                          : 'Lịch Thi'}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-end gap-2.5">
              <button 
                onClick={() => setSelectedEvent(null)}
                className="px-5 py-2 bg-white hover:bg-slate-100 text-slate-700 font-bold text-sm rounded-lg transition-colors border border-slate-200 cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
