export default function Spinner({ label = 'جارٍ التحميل...' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12 text-slate-400">
      <div className="w-10 h-10 rounded-full border-4 border-slate-600 border-t-emerald-400 animate-spin" />
      <span className="text-sm">{label}</span>
    </div>
  );
}
