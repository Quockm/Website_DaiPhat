export default function ActiveCourseBadges({ value, compact = false }: { value?: string | null; compact?: boolean }) {
  const courses = (value || "")
    .split(",")
    .map(item => item.trim())
    .filter(Boolean);

  if (courses.length === 0) {
    return <span className="text-slate-400 font-medium text-xs">Chưa phân công</span>;
  }

  return (
    <div className={`flex flex-wrap gap-1 ${compact ? "" : "max-w-[220px]"}`}>
      {courses.map(course => (
        <span key={course} className="inline-block max-w-full truncate px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[11px] md:text-xs font-bold border border-indigo-100" title={course}>
          {course}
        </span>
      ))}
    </div>
  );
}
