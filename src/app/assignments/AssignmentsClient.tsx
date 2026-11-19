'use client';

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import Link from "next/link";
import { ArrowLeft, Search, Users, Car, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { AssignmentCourse, AssignmentTeacher, AssignmentCar, saveAssignment } from "@/actions/assignments";

export default function AssignmentsClient({
  initialCourses,
  initialTeachers,
  initialCars
}: {
  initialCourses: AssignmentCourse[];
  initialTeachers: AssignmentTeacher[];
  initialCars: AssignmentCar[];
}) {
  const [courses] = useState(initialCourses);
  const [teachers, setTeachers] = useState(initialTeachers);
  const [cars, setCars] = useState(initialCars);
  
  const [selectedCourse, setSelectedCourse] = useState<AssignmentCourse | null>(courses[0] || null);
  const [courseSearch, setCourseSearch] = useState("");
  const [teacherSearch, setTeacherSearch] = useState("");
  const [carSearch, setCarSearch] = useState("");
  const [trungTamFilter, setTrungTamFilter] = useState("Đại Phát");
  
  const [isPending, startTransition] = useTransition();
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Local state for checkboxes
  const [selectedTeacherIds, setSelectedTeacherIds] = useState<string[]>(() =>
    courses[0] ? initialTeachers.filter(t => t.khoas.includes(courses[0].id)).map(t => t.id) : []
  );
  const [selectedCarIds, setSelectedCarIds] = useState<string[]>(() =>
    courses[0] ? initialCars.filter(c => c.khoas.includes(courses[0].id)).map(c => c.id) : []
  );

  // When a course is selected, initialize the checkboxes based on their 'khoas' array
  const handleSelectCourse = (course: AssignmentCourse) => {
    setSelectedCourse(course);
    setSaveSuccess(false);
    
    const assignedTIds = teachers.filter(t => t.khoas.includes(course.id)).map(t => t.id);
    setSelectedTeacherIds(assignedTIds);
    
    const assignedCIds = cars.filter(c => c.khoas.includes(course.id)).map(c => c.id);
    setSelectedCarIds(assignedCIds);
  };

  const toggleTeacher = (id: string) => {
    setSelectedTeacherIds(prev => 
      prev.includes(id) ? prev.filter(tid => tid !== id) : [...prev, id]
    );
    setSaveSuccess(false);
  };

  const toggleCar = (id: string) => {
    setSelectedCarIds(prev => 
      prev.includes(id) ? prev.filter(cid => cid !== id) : [...prev, id]
    );
    setSaveSuccess(false);
  };

  const handleSave = () => {
    if (!selectedCourse) return;
    
    startTransition(async () => {
      try {
        await saveAssignment(selectedCourse.id, selectedTeacherIds, selectedCarIds);
        
        // Update local state to reflect new assignments
        setTeachers(prev => prev.map(t => {
          let newKhoas = [...t.khoas];
          const isSelected = selectedTeacherIds.includes(t.id);
          const hasCourse = newKhoas.includes(selectedCourse.id);
          if (isSelected && !hasCourse) newKhoas.push(selectedCourse.id);
          else if (!isSelected && hasCourse) newKhoas = newKhoas.filter(k => k !== selectedCourse.id);
          return { ...t, khoas: newKhoas };
        }));
        
        setCars(prev => prev.map(c => {
          let newKhoas = [...c.khoas];
          const isSelected = selectedCarIds.includes(c.id);
          const hasCourse = newKhoas.includes(selectedCourse.id);
          if (isSelected && !hasCourse) newKhoas.push(selectedCourse.id);
          else if (!isSelected && hasCourse) newKhoas = newKhoas.filter(k => k !== selectedCourse.id);
          return { ...c, khoas: newKhoas };
        }));

        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 3000);
      } catch (e) {
        console.error("Save failed", e);
        alert("Lỗi khi lưu phân công!");
      }
    });
  };

  const filteredCourses = courses.filter(c => 
    (c.trungTam === trungTamFilter) &&
    (c.id.toLowerCase().includes(courseSearch.toLowerCase()) || 
    c.name.toLowerCase().includes(courseSearch.toLowerCase()))
  );
  
  const filteredTeachers = teachers.filter(t => {
    if (t.trungTam !== trungTamFilter) return false;
    
    // Only show if NOT assigned elsewhere OR if already assigned to this specific course
    const isAssignedElsewhere = t.khoas.some(k => k !== selectedCourse?.id);
    if (isAssignedElsewhere && !selectedTeacherIds.includes(t.id)) return false;

    return t.name.toLowerCase().includes(teacherSearch.toLowerCase()) || 
           t.id.toLowerCase().includes(teacherSearch.toLowerCase());
  });
  
  const filteredCars = cars.filter(c => {
    if (c.trungTam !== trungTamFilter) return false;
    
    // Only show if NOT assigned elsewhere OR if already assigned to this specific course
    const isAssignedElsewhere = c.khoas.some(k => k !== selectedCourse?.id);
    if (isAssignedElsewhere && !selectedCarIds.includes(c.id)) return false;

    return c.id.toLowerCase().includes(carSearch.toLowerCase());
  });

  return (
    <div className="space-y-5 w-full min-w-0">
      <div className="flex items-center justify-between gap-4">
        <Link href="/courses" className="shrink-0 p-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors text-slate-600 shadow-xs">
          <ArrowLeft className="w-4 h-4" />
        </Link>
        
        <select
          value={trungTamFilter}
          onChange={(e) => { 
            setTrungTamFilter(e.target.value); 
            const firstFilteredCourse = courses.find(c => c.trungTam === e.target.value);
            if (firstFilteredCourse) handleSelectCourse(firstFilteredCourse);
            else setSelectedCourse(null);
          }}
          className="h-9 px-3 border border-slate-200 rounded-lg text-sm font-bold bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-xs"
        >
          <option value="Đại Phát">Trung tâm Đại Phát</option>
          <option value="Tiến Thành">Trung tâm Tiến Thành</option>
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* Left Column: Courses */}
        <div className="lg:col-span-1 bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
          <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 space-y-3">
            <h2 className="text-base font-extrabold text-slate-900">1. Chọn Khóa Học</h2>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input 
                type="text" 
                placeholder="Tìm mã/tên khóa..." 
                className="h-9 pl-9 pr-4 w-full border border-slate-200 rounded-lg bg-white text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500" 
                value={courseSearch}
                onChange={e => setCourseSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="p-4 max-h-[620px] overflow-y-auto space-y-2 bg-white">
            {filteredCourses.length === 0 ? (
               <div className="text-center text-slate-500 py-6 text-sm font-medium">Không tìm thấy khóa học</div>
            ) : filteredCourses.map(course => {
              const countT = teachers.filter(t => t.khoas.includes(course.id)).length;
              const countC = cars.filter(c => c.khoas.includes(course.id)).length;
              return (
                <div 
                  key={course.id} 
                  onClick={() => handleSelectCourse(course)}
                  className={`p-3 rounded-lg border cursor-pointer transition-all ${selectedCourse?.id === course.id ? 'border-indigo-600 bg-indigo-50/70 shadow-xs' : 'border-slate-200 hover:border-indigo-300 hover:bg-slate-50/60'}`}
                >
                  <div className="font-extrabold text-slate-900 text-sm whitespace-nowrap">[{course.id}]</div>
                  <div className="font-semibold text-slate-600 text-sm mt-0.5">{course.name}</div>
                  <div className="flex flex-wrap justify-between items-center gap-2 mt-2 text-xs font-bold border-t border-slate-200/80 pt-2">
                    <span className="text-slate-500 whitespace-nowrap">Hạng: {course.type}</span>
                    <span className="text-rose-600 whitespace-nowrap">HV: {course.hv}</span>
                    <span className="text-indigo-600 whitespace-nowrap">GV: {countT}</span>
                    <span className="text-slate-700 whitespace-nowrap">Xe: {countC}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Assignment Details */}
        <div className="lg:col-span-2 bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
          <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
                <Users className="h-5 w-5" />
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
                2. Chi Tiết Phân Công: {selectedCourse ? selectedCourse.name : 'Chưa chọn'}
              </h2>
            </div>
            <button 
              onClick={handleSave}
              disabled={isPending || !selectedCourse}
              className={`h-9 px-4 rounded-lg text-xs sm:text-sm font-bold transition-colors shadow-xs flex items-center justify-center gap-2 shrink-0 whitespace-nowrap ${saveSuccess ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 disabled:cursor-not-allowed'}`}
            >
              {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              {saveSuccess ? 'Đã Lưu Thành Công!' : 'Lưu Phân Công'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
            {/* Teachers List */}
            <div className="flex flex-col bg-white min-w-0">
              <div className="bg-slate-50 text-slate-800 text-xs font-bold uppercase tracking-wider px-4 py-3 border-b border-slate-200 flex justify-between items-center">
                <span className="flex items-center gap-2 whitespace-nowrap"><Users className="w-4 h-4 text-indigo-600" /> Giáo viên</span>
                <span className="bg-indigo-50 text-indigo-700 border border-indigo-100 px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap">{selectedTeacherIds.length} Đã chọn</span>
              </div>
              <div className="p-3 border-b border-slate-200 bg-white">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input 
                    type="text" 
                    placeholder="Tìm GV..." 
                    className="h-9 pl-9 pr-4 w-full border border-slate-200 rounded-lg bg-white text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500" 
                    value={teacherSearch}
                    onChange={e => setTeacherSearch(e.target.value)}
                  />
                </div>
              </div>
              <div className="max-h-[500px] overflow-y-auto p-3 space-y-1.5">
                {filteredTeachers.map(gv => {
                  const isChecked = selectedTeacherIds.includes(gv.id);
                  const isAssignedElsewhere = gv.khoas.some(k => k !== selectedCourse?.id);
                  return (
                    <label key={gv.id} className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-all ${isChecked ? 'bg-indigo-50/70 border-indigo-200 shadow-xs' : 'bg-white hover:bg-indigo-50/25 border-slate-200/70 hover:border-slate-300'}`}>
                      <input 
                        type="checkbox" 
                        checked={isChecked}
                        onChange={() => toggleTeacher(gv.id)}
                        disabled={!selectedCourse}
                        className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600 shrink-0" 
                      />
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-slate-800 text-sm flex items-center justify-between gap-2">
                          <span className="truncate">{gv.name}</span>
                          <span className="text-xs font-bold text-slate-500 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0">{gv.type}</span>
                        </div>
                        {isAssignedElsewhere && !isChecked && (
                           <div className="text-xs font-semibold text-amber-600 mt-1">Đang dạy: {gv.khoas.join(', ')}</div>
                        )}
                        {isChecked && (
                           <div className="text-xs font-bold text-indigo-600 mt-1">Sẽ dạy: {[...new Set([...gv.khoas, selectedCourse?.id])].filter(Boolean).join(', ')}</div>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Cars List */}
            <div className="flex flex-col bg-white min-w-0">
              <div className="bg-slate-50 text-slate-800 text-xs font-bold uppercase tracking-wider px-4 py-3 border-b border-slate-200 flex justify-between items-center">
                <span className="flex items-center gap-2 whitespace-nowrap"><Car className="w-4 h-4 text-indigo-600" /> Xe tập lái</span>
                <span className="bg-indigo-50 text-indigo-700 border border-indigo-100 px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap">{selectedCarIds.length} Đã chọn</span>
              </div>
              <div className="p-3 border-b border-slate-200 bg-white">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input 
                    type="text" 
                    placeholder="Tìm Xe..." 
                    className="h-9 pl-9 pr-4 w-full border border-slate-200 rounded-lg bg-white text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500" 
                    value={carSearch}
                    onChange={e => setCarSearch(e.target.value)}
                  />
                </div>
              </div>
              <div className="max-h-[500px] overflow-y-auto p-3 space-y-1.5">
                {filteredCars.map(xe => {
                  const isChecked = selectedCarIds.includes(xe.id);
                  const isAssignedElsewhere = xe.khoas.some(k => k !== selectedCourse?.id);
                  return (
                    <label key={xe.id} className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-all ${isChecked ? 'bg-indigo-50/70 border-indigo-200 shadow-xs' : 'bg-white hover:bg-indigo-50/25 border-slate-200/70 hover:border-slate-300'}`}>
                      <input 
                        type="checkbox" 
                        checked={isChecked}
                        onChange={() => toggleCar(xe.id)}
                        disabled={!selectedCourse}
                        className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600 shrink-0" 
                      />
                      <div className="flex-1 min-w-0">
                        <div className="font-extrabold text-slate-900 text-sm flex items-center justify-between gap-2">
                          <span className="whitespace-nowrap">{xe.id}</span>
                          <span className="text-xs font-bold text-slate-500 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0">{xe.type}</span>
                        </div>
                        {isAssignedElsewhere && !isChecked && (
                           <div className="text-xs font-semibold text-amber-600 mt-1">Đang gắn: {xe.khoas.join(', ')}</div>
                        )}
                        {isChecked && (
                           <div className="text-xs font-bold text-indigo-600 mt-1">Sẽ gắn: {[...new Set([...xe.khoas, selectedCourse?.id])].filter(Boolean).join(', ')}</div>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
          {selectedCourse && (
            <div className="px-4 py-3 bg-amber-50/80 border-t border-amber-200 flex items-center gap-2 text-xs sm:text-sm font-bold text-amber-800">
              <AlertCircle className="w-4 h-4 shrink-0" /> Khóa <span className="whitespace-nowrap">{selectedCourse.id}</span> có {selectedCourse.hv} học viên. Đã chọn {selectedTeacherIds.length} GV và {selectedCarIds.length} Xe.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
