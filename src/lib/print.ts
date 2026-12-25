import type { AppData, ClassRow, Entry, Teacher } from './types';
import { DAYS, PERIODS, academicYear, formatDateAr, formatHijri, sectionLabel } from './constants';

export type SheetSpec =
  | { kind: 'all-weekly' }
  | { kind: 'class-weekly'; classId: string }
  | { kind: 'class-daily'; classId: string; day: string }
  | { kind: 'teacher-weekly'; teacherId: string };

export interface PrintCtx {
  data: AppData;
  schoolName: string;
  subjectLabel: (k: string | null | undefined) => string;
  subjectColor: (k: string | null | undefined) => string;
}

const esc = (v: unknown) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const BREAKS: Record<number, string> = { 2: 'الاستراحة الأولى (9:35 - 9:55)', 4: 'الاستراحة الثانية (11:30 - 11:45)' };

const LOGO = `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"/></svg>`;

function classLabel(c?: ClassRow) {
  return c ? `الصف ${c.grade} – الشعبة ${sectionLabel(c.section)}` : '—';
}
function classShort(c?: ClassRow) {
  return c ? `${c.grade} / ${sectionLabel(c.section)}` : 'â';
}

function header(ctx: PrintCtx, title: string, now: Date) {
  return `
  <header class="hdr">
    <div class="hdr-side">
      <div class="school">${esc(ctx.schoolName)}</div>
      <div class="muted">المرحلة الابتدائية</div>
      <div class="muted">العام الدراسي: ${esc(ctx.data.settings.academic_year || academicYear(now))}</div>
    </div>
    <div class="hdr-center">
      <div class="logo">${LOGO}</div>
      <div class="title">${esc(title)}</div>
    </div>
    <div class="hdr-side left">
      <div class="muted">تاريخ الإصدار</div>
      <div class="date">${esc(formatDateAr(now))}</div>
      <div class="muted small">${esc(formatHijri(now))}</div>
    </div>
  </header>`;
}

function chips(items: [string, string][]) {
  return `<div class="chips">${items.map(([k, v]) => `<div class="chip"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>`;
}

function footer(ctx: PrintCtx, signers: string[], page: number, total: number, now: Date) {
  const names: Record<string, string> = {
    'مدير المدرسة': ctx.data.settings.principal_name || '',
    'وكيل الشؤون التعليمية': ctx.data.settings.deputy_name || '',
  };
  return `
  <footer class="ftr">
    <div class="signs">
      ${signers
        .map(
          (s) => `<div class="sign"><div class="sign-t">${esc(s)}</div><div class="sign-n">${esc(names[s] || '')}</div><div class="sign-l">التوقيع: ..........................</div></div>`,
        )
        .join('')}
    </div>
    <div class="footline">
      <span>School Management System — صدر آلياً من نظام إدارة المدرسة بتاريخ ${esc(formatDateAr(now))}</span>
      <span>صفحة ${page} من ${total}</span>
    </div>
  </footer>`;
}

function cellHtml(ctx: PrintCtx, list: Entry[], mode: 'class' | 'teacher') {
  if (!list.length) return `<td class="empty">â</td>`;
  const { classes, teachers } = ctx.data;
  if (list.length > 1) {
    const names = list.map((e) => (mode === 'class' ? teachers.find((x) => x.id === e.teacher_id)?.name : classShort(classes.find((x) => x.id === e.class_id))) || '').join(' ، ');
    return `<td class="clash"><div class="cell" style="border-right-color:#dc2626;background:#fee2e2"><div class="c-top" style="color:#b91c1c">⚠ تعارض (${list.length})</div><div class="c-bot">${esc(names)}</div></div></td>`;
  }
  const inner = list
    .map((e) => {
      const color = ctx.subjectColor(e.subject);
      const t = teachers.find((x) => x.id === e.teacher_id);
      const c = classes.find((x) => x.id === e.class_id);
      const top = mode === 'class' ? ctx.subjectLabel(e.subject) : classShort(c);
      const bottom = mode === 'class' ? t?.name || '' : ctx.subjectLabel(e.subject);
      return `<div class="cell" style="border-right-color:${color};background:${color}14"><div class="c-top">${esc(top)}</div><div class="c-bot">${esc(bottom)}</div></div>`;
    })
    .join('');
  return `<td class="${list.length > 1 ? 'clash' : ''}">${inner}</td>`;
}

function weeklyTable(ctx: PrintCtx, pick: (day: string, period: number) => Entry[], mode: 'class' | 'teacher') {
  let rows = '';
  for (const p of PERIODS) {
    rows += `<tr><th class="per"><div class="pn">الحصة ${p.num}</div><div class="pt">${p.time}</div></th>${DAYS.map((d) => cellHtml(ctx, pick(d, p.num), mode)).join('')}</tr>`;
    if (BREAKS[p.num]) rows += `<tr class="brk"><td colspan="${DAYS.length + 1}">${BREAKS[p.num]}</td></tr>`;
  }
  return `<table class="grid"><thead><tr><th class="corner">الحصة / اليوم</th>${DAYS.map((d) => `<th>${d}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
}

function summaryTable(head: string[], rows: string[][]) {
  if (!rows.length) return '';
  return `<table class="sum"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`;
}

function classWeekly(ctx: PrintCtx, cls: ClassRow, now: Date) {
  const entries = ctx.data.entries.filter((e) => e.class_id === cls.id);
  const bySubject = new Map<string, { count: number; teachers: Set<string> }>();
  for (const e of entries) {
    const k = e.subject || '';
    if (!bySubject.has(k)) bySubject.set(k, { count: 0, teachers: new Set() });
    const s = bySubject.get(k)!;
    s.count++;
    const t = ctx.data.teachers.find((x) => x.id === e.teacher_id);
    if (t) s.teachers.add(t.name);
  }
  const rows = [...bySubject.entries()].map(([k, v]) => [ctx.subjectLabel(k), [...v.teachers].join('، '), String(v.count)]);
  return {
    title: 'الجدول الدراسي الأسبوعي',
    signers: ['وكيل الشؤون التعليمية', 'مدير المدرسة'],
    body: `
      ${chips([
        ['الصف', cls.grade],
        ['الشعبة', sectionLabel(cls.section)],
        ['الأيام', 'الأحد – الخميس'],
        ['مجموع الحصص', `${entries.length} حصة`],
      ])}
      ${weeklyTable(ctx, (d, p) => entries.filter((e) => e.day === d && e.period === p), 'class')}
      <div class="sec-t">توزيع المواد والمدرسين</div>
      ${summaryTable(['المادة', 'المدرس', 'عدد الحصص'], rows) || '<p class="none">لا توجد حصص مسجلة لهذه الشعبة.</p>'}`,
  };
}

function classDaily(ctx: PrintCtx, cls: ClassRow, day: string) {
  const entries = ctx.data.entries.filter((e) => e.class_id === cls.id && e.day === day);
  let rows = '';
  for (const p of PERIODS) {
    const e = entries.find((x) => x.period === p.num);
    const t = e ? ctx.data.teachers.find((x) => x.id === e.teacher_id) : undefined;
    const color = e ? ctx.subjectColor(e.subject) : '#cbd5e1';
    rows += `<tr>
      <th class="per"><div class="pn">${p.num}</div></th>
      <td class="time">${p.time}</td>
      <td><div class="dsub" style="border-right-color:${color}">${e ? esc(ctx.subjectLabel(e.subject)) : '<span class="faint">حصة فارغة</span>'}</div></td>
      <td>${esc(t?.name || 'â')}</td>
      <td class="notes"></td>
    </tr>`;
    if (BREAKS[p.num]) rows += `<tr class="brk"><td colspan="5">${BREAKS[p.num]}</td></tr>`;
  }
  return {
    title: `الجدول اليومي – يوم ${day}`,
    signers: ['وكيل الشؤون التعليمية', 'مدير المدرسة'],
    body: `
      ${chips([
        ['الصف', cls.grade],
        ['الشعبة', sectionLabel(cls.section)],
        ['اليوم', day],
        ['حصص اليوم', `${entries.length} من ${PERIODS.length}`],
      ])}
      <table class="grid daily"><thead><tr><th style="width:16mm">الحصة</th><th style="width:32mm">التوقيت</th><th>المادة</th><th>المدرس</th><th style="width:36mm">ملاحظات</th></tr></thead><tbody>${rows}</tbody></table>`,
  };
}

function teacherWeekly(ctx: PrintCtx, t: Teacher) {
  const entries = ctx.data.entries.filter((e) => e.teacher_id === t.id);
  const byClass = new Map<string, { count: number; subjects: Set<string> }>();
  for (const e of entries) {
    if (!byClass.has(e.class_id)) byClass.set(e.class_id, { count: 0, subjects: new Set() });
    const b = byClass.get(e.class_id)!;
    b.count++;
    b.subjects.add(ctx.subjectLabel(e.subject));
  }
  const rows = [...byClass.entries()]
    .sort((a, b) => {
      const ca = ctx.data.classes.find((c) => c.id === a[0]);
      const cb = ctx.data.classes.find((c) => c.id === b[0]);
      return (ca?.grade_order || 0) - (cb?.grade_order || 0) || (ca?.section || '').localeCompare(cb?.section || '');
    })
    .map(([cid, v]) => [classLabel(ctx.data.classes.find((c) => c.id === cid)), [...v.subjects].join('، '), String(v.count)]);
  const assigned = t.classes.map((id) => ctx.data.classes.find((c) => c.id === id)).filter(Boolean) as ClassRow[];
  return {
    title: 'الجدول الأسبوعي للمدرس',
    signers: ['توقيع المدرس', 'مدير المدرسة'],
    body: `
      ${chips([
        ['المدرس', t.name],
        ['المواد', (t.assignments?.length ? t.assignments.map((item) => ctx.subjectLabel(item.subject)) : [ctx.subjectLabel(t.subject)]).join('، ')],
        ['النصاب الأسبوعي', `${entries.length} حصة`],
        ['الشعب', `${byClass.size || assigned.length}`],
      ])}
      ${weeklyTable(ctx, (d, p) => entries.filter((e) => e.day === d && e.period === p), 'teacher')}
      <div class="sec-t">الصفوف والشعب التي يدرّسها</div>
      ${
        summaryTable(['الصف والشعبة', 'المادة', 'عدد الحصص'], rows) ||
        (assigned.length
          ? `<p class="none">مُسند إلى: ${esc(assigned.map(classLabel).join('، '))} — لا توجد حصص مجدولة بعد.</p>`
          : '<p class="none">لا توجد حصص مجدولة لهذا المدرس.</p>')
      }`,
  };
}


function allClassesWeekly(ctx: PrintCtx, now: Date) {
  const classes = [...ctx.data.classes].sort((a, b) => (a.grade_order || 0) - (b.grade_order || 0) || a.section.localeCompare(b.section));
  const cell = (classId: string, day: string, period: number) => {
    const entry = ctx.data.entries.find((e) => e.class_id === classId && e.day === day && e.period === period);
    if (!entry) return '<td class="all-empty">—</td>';
    const teacher = ctx.data.teachers.find((t) => t.id === entry.teacher_id);
    return `<td class="all-filled"><b>${esc(ctx.subjectLabel(entry.subject))}</b><small>${esc(teacher?.name || '—')}</small></td>`;
  };
  let rows = '';
  for (const day of DAYS) {
    PERIODS.forEach((period, index) => {
      rows += '<tr>';
      if (index === 0) rows += `<th class="all-day" rowspan="${PERIODS.length}">${esc(day)}</th>`;
      rows += `<th class="all-period">${esc(String(period.num))}<small>${esc(period.time)}</small></th>`;
      rows += classes.map((c) => cell(c.id, day, period.num)).join('');
      rows += '</tr>';
    });
  }
  const head = classes.map((c) => `<th>${esc(`الصف ${c.grade} ${(c.section === 'A' ? 'ألف' : c.section === 'B' ? 'باء' : c.section)}`)}</th>`).join('');
  return {
    title: 'الجدول الأسبوعي الموحد لجميع الصفوف والشُعب',
    signers: ['مدير المدرسة', 'مسؤول الجدول'],
    body: `<div class="all-summary">جدول أسبوعي موحد — ${classes.length} صفاً وشعبة — ${DAYS.length} أيام — ${PERIODS.length} حصص يومياً</div><table class="all-grid"><thead><tr><th class="all-corner">اليوم</th><th class="all-corner">الحصة</th>${head}</tr></thead><tbody>${rows}</tbody></table>`
  };
}

const CSS = `
@page { size: A4 portrait; margin: 0; }
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{font-family:'Tajawal',Tahoma,sans-serif;color:#0f172a;background:#cbd5e1;direction:rtl;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet{width:210mm;height:297mm;padding:13mm 13mm 11mm;background:#fff;margin:6mm auto;box-shadow:0 6px 28px rgba(15,23,42,.25);display:flex;flex-direction:column;overflow:hidden;position:relative}
body.pdf{background:#fff}
body.pdf .sheet{margin:0;box-shadow:none}
@media print{body{background:#fff}.sheet{margin:0;box-shadow:none;break-after:page;page-break-after:always}.sheet:last-child{break-after:auto;page-break-after:auto}}
.sheet::before{content:'';position:absolute;top:0;right:0;left:0;height:3.2mm;background:linear-gradient(90deg,#0f766e,#10b981,#0f766e)}
.hdr{display:flex;align-items:center;justify-content:space-between;gap:6mm;padding-bottom:4mm;border-bottom:.6mm solid #0f766e}
.hdr-side{width:52mm;line-height:1.55}
.hdr-side.left{text-align:left}
.school{font-size:14.5pt;font-weight:800;color:#0f766e}
.muted{font-size:9pt;color:#475569}
.small{font-size:8pt}
.date{font-size:10.5pt;font-weight:700}
.hdr-center{flex:1;text-align:center}
.logo{width:11mm;height:11mm;border-radius:3.5mm;background:linear-gradient(135deg,#10b981,#0d9488);display:flex;align-items:center;justify-content:center;margin:0 auto 2mm}
.title{font-size:15pt;font-weight:800;color:#0f172a;white-space:nowrap}
.chips{display:flex;gap:2.5mm;margin:3.5mm 0 3mm}
.chip{flex:1;border:.3mm solid #cbd5e1;border-radius:2.5mm;padding:2mm 3mm;background:#f8fafc;display:flex;flex-direction:column;gap:.6mm}
.chip span{font-size:8pt;color:#64748b}
.chip b{font-size:11pt;color:#0f172a}
table{width:100%;border-collapse:collapse}
.grid{table-layout:fixed;border:.35mm solid #94a3b8}
.grid th,.grid td{border:.3mm solid #cbd5e1;text-align:center;vertical-align:middle}
.grid thead th{background:#0f766e;color:#fff;font-size:10.5pt;font-weight:700;padding:2.6mm 1mm}
.grid thead th.corner{width:24mm;font-size:8.5pt}
.grid th.per{background:#f1f5f9;padding:1mm}
.pn{font-size:10pt;font-weight:800;color:#0f766e}
.pt{font-size:7.5pt;color:#64748b;direction:ltr}
.grid td{height:15.5mm;padding:1mm}
.grid.daily td{height:20mm;font-size:11pt}
.grid td.empty{color:#cbd5e1;font-size:11pt}
.grid td.clash{background:#fee2e2}
.cell{border-right:1.2mm solid #10b981;border-radius:1.6mm;padding:1mm 1.6mm;text-align:right;height:100%;display:flex;flex-direction:column;justify-content:center;gap:.6mm}
.cell + .cell{margin-top:1mm}
.grid td .cell{max-height:14mm;overflow:hidden}
.c-top{font-size:9.6pt;font-weight:700;line-height:1.3}
.c-bot{font-size:8.2pt;color:#334155;line-height:1.3}
.brk td{background:#ecfdf5;color:#047857;font-size:8pt;font-weight:700;height:auto!important;padding:1.1mm!important;letter-spacing:0}
.time{direction:ltr;font-size:10pt;color:#334155}
.dsub{border-right:1.4mm solid #10b981;padding:2mm 3mm;text-align:right;font-weight:700}
.faint{color:#94a3b8;font-weight:400}
.notes{background:#fcfcfd}
.sec-t{margin:3.5mm 0 1.5mm;font-size:11pt;font-weight:800;color:#0f766e;display:flex;align-items:center;gap:2mm}
.sec-t::before{content:'';width:1.4mm;height:4.5mm;background:#10b981;border-radius:1mm}
.sum th{background:#f1f5f9;color:#0f172a;font-size:8.8pt;padding:1.3mm;border:.3mm solid #cbd5e1;text-align:right}
.sum td{font-size:8.6pt;padding:1.1mm 1.8mm;border:.3mm solid #e2e8f0}
.sum tr:nth-child(even) td{background:#f8fafc}
.none{font-size:9.5pt;color:#64748b}
.ftr{margin-top:auto;padding-top:3mm}
.signs{display:flex;justify-content:space-between;gap:10mm;margin-bottom:2.5mm}
.sign{flex:1;font-size:9.2pt;line-height:1.7}
.sign-t{font-weight:800}
.sign-n{min-height:4mm;color:#334155}
.sign-l{color:#475569}
.footline{display:flex;justify-content:space-between;border-top:.3mm solid #cbd5e1;padding-top:2mm;font-size:7.8pt;color:#64748b}

.sheet.all-sheet{width:420mm;height:297mm;padding:8mm 8mm 7mm;display:flex;flex-direction:column}
.all-summary{font-size:8pt;font-weight:700;text-align:center;margin:1mm 0 2mm;color:#334155}
.all-grid{width:100%;table-layout:fixed;border-collapse:collapse;direction:rtl;flex:1}
.all-grid th,.all-grid td{border:.25mm solid #94a3b8;text-align:center;vertical-align:middle;padding:.6mm .35mm;overflow:hidden}
.all-grid thead th{background:#0f766e;color:#fff;font-size:6.2pt;height:9mm}
.all-grid .all-corner{width:12mm}
.all-grid .all-day{background:#e2e8f0;color:#0f172a;font-size:7pt;width:12mm}
.all-grid .all-period{background:#f1f5f9;color:#0f172a;font-size:6pt;width:13mm}
.all-grid .all-period small{display:block;font-size:4.5pt;font-weight:400;direction:ltr}
.all-grid td{height:7.5mm;font-size:5.6pt;line-height:1.15}
.all-grid td small{display:block;font-size:4.8pt;color:#475569;margin-top:.4mm}
.all-grid td.all-filled{background:#f0fdfa}
.all-grid td.all-empty{color:#cbd5e1}

`;

export function buildDocument(specs: SheetSpec[], ctx: PrintCtx, docTitle: string, opts: { pdf?: boolean } = {}) {
  const now = new Date();
  const sheets: string[] = [];
  const built = specs
    .map((s) => {
      if (s.kind === 'all-weekly') return allClassesWeekly(ctx, now);
      if (s.kind === 'class-weekly') {
        const c = ctx.data.classes.find((x) => x.id === s.classId);
        return c ? classWeekly(ctx, c, now) : null;
      }
      if (s.kind === 'class-daily') {
        const c = ctx.data.classes.find((x) => x.id === s.classId);
        return c ? classDaily(ctx, c, s.day) : null;
      }
      const t = ctx.data.teachers.find((x) => x.id === s.teacherId);
      return t ? teacherWeekly(ctx, t) : null;
    })
    .filter(Boolean) as { title: string; body: string; signers: string[] }[];
  built.forEach((b, i) => {
    sheets.push(`<section class="sheet ${specs[i]?.kind === 'all-weekly' ? 'all-sheet' : ''}">${header(ctx, b.title, now)}${b.body}${footer(ctx, b.signers, i + 1, built.length, now)}</section>`);
  });
  if (!sheets.length) {
    sheets.push(`<section class="sheet">${header(ctx, docTitle, now)}<p class="none" style="margin-top:20mm;text-align:center">لا توجد بيانات للتصدير.</p></section>`);
  }
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(docTitle)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800&display=swap" rel="stylesheet">
<style>${CSS}</style></head><body class="${opts.pdf ? 'pdf' : ''}">${sheets.join('')}</body></html>`;
}

export function sheetCount(html: string) {
  return (html.match(/class="sheet(?:\s[^"]*)?"/g) || []).length;
}

function loadIframe(
  html: string,
  style: string,
  opts?: { timeoutMs?: number; offline?: boolean },
): Promise<HTMLIFrameElement> {
  return new Promise((resolve, reject) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = style;
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      iframe.remove();
      reject(new Error('انتهت مهلة تحميل المعاينة'));
    }, opts?.timeoutMs ?? 10000);
    iframe.onload = async () => {
      if (settled) return;
      const doc = iframe.contentDocument;
      try {
        if (!doc) throw new Error('تعذر قراءة مستند المعاينة');
        if (!opts?.offline) {
          await Promise.race([
            Promise.all([
              doc.fonts.load('400 12px Tajawal'),
              doc.fonts.load('700 12px Tajawal'),
              doc.fonts.load('800 12px Tajawal'),
              doc.fonts.ready,
            ]).catch(() => undefined),
            new Promise((r) => setTimeout(r, 1500)),
          ]);
        }
        settled = true;
        clearTimeout(timer);
        setTimeout(() => resolve(iframe), 150);
      } catch (e) {
        settled = true;
        clearTimeout(timer);
        iframe.remove();
        reject(e);
      }
    };
    iframe.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      iframe.remove();
      reject(new Error('تعذر تحميل المعاينة'));
    };
    document.body.appendChild(iframe);
    iframe.srcdoc = opts?.offline
      ? html.replace(/<link[^>]*fonts\.(googleapis|gstatic)\.com[^>]*>/gi, '')
      : html;
  });
}

export async function downloadPdf(html: string, filename: string, onProgress?: (done: number, total: number) => void) {
  const [{ jsPDF }, h2c] = await Promise.all([import('jspdf'), import('html2canvas-pro')]);
  const html2canvas = h2c.default;
  const isLandscapeGradeSheet = /@page\\s*\\{\\s*size:\\s*A4\\s+landscape/i.test(html);
  const safeHtml = html
    .replace(/<body([^>]*)>/i, (_match, attrs) => `<body${attrs.replace(/\\sclass=(["'])[^"']*\\1/i, '')} class="pdf">`)
    .replace(/<link[^>]*fonts\\.(googleapis|gstatic)\\.com[^>]*>/gi, '')
    .replace(/'Tajawal',\\s*/g, '');
  const iframe = await loadIframe(
    safeHtml,
    isLandscapeGradeSheet
      ? 'position:fixed;left:-14000px;top:0;width:1250px;height:900px;border:0;'
      : 'position:fixed;left:-12000px;top:0;width:820px;height:1200px;border:0;',
    { offline: true, timeoutMs: 10000 },
  );
  try {
    const doc = iframe.contentDocument!;
    const sheets = Array.from(doc.querySelectorAll<HTMLElement>('.sheet'));
    const firstAll = !!sheets[0]?.classList.contains('all-sheet');
    const pdf = new jsPDF({
      orientation: firstAll || isLandscapeGradeSheet ? 'landscape' : 'portrait',
      unit: 'mm',
      format: firstAll ? 'a3' : 'a4',
      compress: true,
    });
    for (let i = 0; i < sheets.length; i++) {
      const isAll = sheets[i].classList.contains('all-sheet');
      const landscape = !isAll && isLandscapeGradeSheet;
      const pageWidth = isAll ? 420 : landscape ? 297 : 210;
      const pageHeight = 297;
      const canvas = await html2canvas(sheets[i], {
        scale: landscape ? 2 : isAll ? 1.1 : 1.5,
        backgroundColor: '#ffffff',
        logging: false,
        useCORS: false,
        windowWidth: landscape ? 1250 : 820,
        windowHeight: landscape ? 900 : 1200,
      });
      const img = canvas.toDataURL('image/jpeg', 0.96);
      if (i > 0) {
        pdf.addPage(isAll ? 'a3' : 'a4', isAll || landscape ? 'landscape' : 'portrait');
      }
      pdf.addImage(img, 'JPEG', 0, 0, pageWidth, landscape ? 210 : pageHeight, undefined, 'FAST');
      onProgress?.(i + 1, sheets.length);
    }
    pdf.setProperties({ title: filename.replace(/\\.pdf$/i, ''), creator: 'School Management System' });
    pdf.save(filename.toLowerCase().endsWith('.pdf') ? filename : filename + '.pdf');
  } finally {
    iframe.remove();
  }
}

export async function printHtml(html: string) {
  const iframe = await loadIframe(html, 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;');
  const win = iframe.contentWindow!;
  const cleanup = () => setTimeout(() => iframe.remove(), 1000);
  win.addEventListener('afterprint', cleanup);
  win.focus();
  win.print();
  setTimeout(() => iframe.isConnected && iframe.remove(), 120000);
}
