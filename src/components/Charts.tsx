export function DonutChart({ data }: { data: { label: string; value: number; color: string }[] }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const r = 70;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="flex flex-col sm:flex-row items-center gap-6 h-full">
      <svg viewBox="0 0 200 200" className="w-44 h-44 shrink-0 -rotate-90">
        <circle cx="100" cy="100" r={r} fill="none" stroke="rgba(100,116,139,.25)" strokeWidth="26" />
        {total > 0 &&
          data.map((d) => {
            const len = (d.value / total) * c;
            const el = (
              <circle key={d.label} cx="100" cy="100" r={r} fill="none" stroke={d.color} strokeWidth="26" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-offset}>
                <title>{`${d.label}: ${d.value}`}</title>
              </circle>
            );
            offset += len;
            return el;
          })}
        <text x="100" y="100" textAnchor="middle" dominantBaseline="central" transform="rotate(90 100 100)" fill="#f1f5f9" fontSize="30" fontWeight="700">{total}</text>
      </svg>
      <ul className="flex-1 grid grid-cols-2 sm:grid-cols-1 gap-x-4 gap-y-1.5 text-sm w-full">
        {data.length === 0 && <li className="text-slate-400">لا توجد بيانات</li>}
        {data.map((d) => (
          <li key={d.label} className="flex items-center gap-2 min-w-0">
            <span className="w-3 h-3 rounded-sm shrink-0" style={{ background: d.color }} />
            <span className="text-slate-300 truncate flex-1">{d.label}</span>
            <span className="font-bold">{d.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function BarChart({ data, max }: { data: { label: string; value: number }[]; max?: number }) {
  const m = Math.max(1, max ?? Math.max(...data.map((d) => d.value), 1));
  return (
    <div className="flex items-end gap-3 sm:gap-5 h-56 pt-6">
      {data.map((d) => (
        <div key={d.label} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
          <span className="text-sm font-bold text-emerald-300">{d.value}</span>
          <div className="w-full max-w-14 rounded-t-lg bg-gradient-to-t from-emerald-600/70 to-emerald-400/90 border border-emerald-400/60 transition-all duration-700" style={{ height: `${(d.value / m) * 100}%`, minHeight: 4 }} />
          <span className="text-xs text-slate-400">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

export function HBars({ data, max, color = '#10b981', suffix = '' }: { data: { label: string; value: number; sub?: string }[]; max: number; color?: string; suffix?: string }) {
  return (
    <ul className="space-y-3">
      {data.map((d) => (
        <li key={d.label}>
          <div className="flex justify-between text-sm mb-1 gap-2">
            <span className="truncate">{d.label} {d.sub && <span className="text-slate-500 text-xs">• {d.sub}</span>}</span>
            <span className="font-semibold shrink-0">{d.value}{suffix}</span>
          </div>
          <div className="h-2 rounded-full bg-slate-700 overflow-hidden">
            <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(100, (d.value / Math.max(1, max)) * 100)}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
