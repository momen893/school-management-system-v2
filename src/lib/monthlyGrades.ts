export const MONTHLY_GRADES_TITLE = 'قائمة الدرجات الشهرية للعام الدراسي (2025/2026)';

export const MONTHLY_GRADES_HEADERS = [
  'ت', 'اسم التلميذ', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول', 'كانون الثاني',
  'معدل الفصل الأول', 'نصف السنة', 'شباط', 'أذار', 'نيسان', 'معدل الفصل الثاني',
  'معدل السعي السنوي', 'الأمتحان النهائي', 'الدرجة النهائية', 'الدور الثاني', 'الدرجة الأخيرة',
];

export type MonthlyGradeStudent = { id: string; name: string; grades: string[] };

const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CSS = `
@page { size: A4 portrait; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; background: #e2e8f0; direction: rtl; color: #000; font-family: Arial,Tahoma,sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sheet { width: 210mm; min-height: 297mm; padding: 7mm 12.7mm 10mm; background: #fff; margin: 6mm auto; box-shadow: 0 4px 20px rgba(0,0,0,.18); overflow: hidden; }
@media print { body { background:#fff; } .sheet { margin:0; box-shadow:none; break-after:page; page-break-after:always; } .sheet:last-child { break-after:auto; page-break-after:auto; } }
.title { margin:0 0 3mm; text-align:center; font-size:20pt; font-weight:700; color:#E5B8B7; }
.subtitle { margin:0 0 5mm; text-align:right; font-size:14pt; white-space:pre-wrap; }
table { width:185mm; border-collapse:collapse; table-layout:fixed; }
col.c-num { width:10mm; } col.c-name { width:40mm; } col.c-grade { width:9mm; }
th,td { border:1pt solid #000; padding:0; }
thead th { height:30mm; background:#D9D9D9; text-align:center; vertical-align:middle; font-size:10pt; }
thead th.v span { display:inline-block; writing-mode:vertical-rl; transform:rotate(180deg); font-size:10pt; }
tbody tr.student td { height:7mm; background:#fff; }
tbody tr.student td.num { background:#F2F2F2; font-size:12pt; font-weight:700; text-align:center; }
tbody tr.student td.name { background:#F2F2F2; font-size:11pt; text-align:right; padding:0 1mm; }
.sign td { height:20mm; background:#F2F2F2; font-size:11pt; font-weight:700; text-align:right; vertical-align:top; padding:1mm; }
`;

export function buildMonthlyGradesHtml(students: MonthlyGradeStudent[] = [], subtitle = ''): string {
  const pages = Math.max(1, Math.ceil(students.length / 25));
  const sheets = Array.from({ length: pages }, (_, page) => {
    const rows = students.slice(page * 25, (page + 1) * 25);
    const head = MONTHLY_GRADES_HEADERS.map((h, i) => {
      const bg = i === 6 ? '#FBD4B4' : i === 7 ? '#F2DBDB' : '#D9D9D9';
      return i < 2 ? `<th style="background:${bg}">${esc(h)}</th>` : `<th class="v" style="background:${bg}"><span>${esc(h)}</span></th>`;
    }).join('');
    const body = rows.map((s, row) => {
      const grades = Array.from({ length: 15 }, (_, i) => {
        const bg = i === 4 ? '#FBD4B4' : i === 5 ? '#F2DBDB' : i === 9 || i === 12 ? '#F2F2F2' : '#fff';
        return `<td style="background:${bg}">${esc(s.grades?.[i] || '')}</td>`;
      }).join('');
      return `<tr class="student"><td class="num">${page * 25 + row + 1}</td><td class="name">${esc(s.name)}</td>${grades}</tr>`;
    }).join('');
    const signCells = Array.from({ length: 15 }, (_, i) => `<td style="background:${i === 4 ? '#FBD4B4' : i === 5 ? '#F2DBDB' : '#F2F2F2'}"></td>`).join('');
    const sign = (label: string) => `<tr class="sign"><td colspan="2">${esc(label)}</td>${signCells}</tr>`;
    const title = page === 0 ? `<p class="title">${esc(MONTHLY_GRADES_TITLE)}</p>` : '';
    return `<section class="sheet">${title}<p class="subtitle">${esc(subtitle)}</p><table><colgroup><col class="c-num"><col class="c-name">${'<col class="c-grade">'.repeat(15)}</colgroup><thead><tr>${head}</tr></thead><tbody>${body}${sign('توقيع معلم المادة')}${sign('توقيع المدقق')}</tbody></table></section>`;
  }).join('');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(MONTHLY_GRADES_TITLE)}</title><style>${CSS}</style></head><body>${sheets}</body></html>`;
}
