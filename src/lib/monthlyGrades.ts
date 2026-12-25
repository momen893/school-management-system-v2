export const MONTHLY_GRADES_TITLE = 'قائمة الدرجات الشهرية للعام الدراسي (2025/2026)';

export const MONTHLY_GRADES_HEADERS = [
  'ت', 'اسم التلميذ', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول', 'كانون الثاني',
  'معدل الفصل الأول', 'نصف السنة', 'شباط', 'أذار', 'نيسان', 'معدل الفصل الثاني',
  'معدل السعي السنوي', 'الأمتحان النهائي', 'الدرجة النهائية', 'الدور الثاني', 'الدرجة الأخيرة',
];

export type MonthlyGradeStudent = { id: string; name: string; grades: string[] };

const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CSS = `
@page { size: A4 landscape; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; direction: rtl; color: #000; font-family: Arial,Tahoma,sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { background: #e2e8f0; }
.sheet { width: 297mm; height: 210mm; padding: 7mm 8mm; background: #fff; margin: 6mm auto; overflow: hidden; page-break-after: always; break-after: page; }
.sheet:last-child { page-break-after: auto; break-after: auto; }
@media print { body { background: #fff; } .sheet { margin: 0; box-shadow: none; } }
.title { margin: 0 0 2mm; text-align: center; font-size: 17pt; line-height: 1.2; font-weight: 700; color: #B98C8B; }
.subtitle { margin: 0 0 3mm; text-align: right; font-size: 12pt; line-height: 1.35; white-space: pre-wrap; min-height: 7mm; }
table { width: 281mm; margin: 0 auto; border-collapse: collapse; table-layout: fixed; direction: rtl; }
col.c-num { width: 9mm; }
col.c-name { width: 45mm; }
col.c-grade { width: 15.133333mm; }
th, td { border: 1.1pt solid #111; padding: 0; box-sizing: border-box; }
thead th { height: 29mm; background: #D9D9D9; text-align: center; vertical-align: middle; font-size: 10pt; font-weight: 700; padding: 1mm .4mm; }
thead th.v span { display: inline-block; writing-mode: vertical-rl; transform: rotate(180deg); font-size: 10pt; line-height: 1.15; max-height: 26mm; }
tbody tr.student td { height: 7.2mm; vertical-align: middle; }
tbody tr.student td.num { background: #F2F2F2; font-size: 11pt; font-weight: 700; text-align: center; vertical-align: middle; line-height: 1; }
tbody tr.student td.name { background: #F2F2F2; font-size: 11pt; text-align: right; vertical-align: middle; padding: 0 1.5mm; overflow-wrap: anywhere; line-height: 1.15; }
tbody tr.student td.grade { background: #fff; text-align: center; vertical-align: middle; font-family: Arial,Tahoma,sans-serif; font-size: 12pt; font-weight: 600; line-height: 1; padding: 0; white-space: nowrap; font-variant-numeric: tabular-nums lining-nums; }
.grade-value { display: inline-block; direction: ltr; unicode-bidi: isolate; text-align: center; vertical-align: middle; line-height: 1; min-width: 1em; }
.sign td { height: 13mm; background: #F2F2F2; font-size: 11pt; font-weight: 700; text-align: right; vertical-align: middle; padding: 1mm 1.5mm; }
`;

export function buildMonthlyGradesHtml(students: MonthlyGradeStudent[] = [], subtitle = ''): string {
  const rowsPerPage = 14;
  const pages = Math.max(1, Math.ceil(students.length / rowsPerPage));
  const sheets = Array.from({ length: pages }, (_, page) => {
    const rows = students.slice(page * rowsPerPage, (page + 1) * rowsPerPage);
    const head = MONTHLY_GRADES_HEADERS.map((h, i) => {
      const bg = i === 6 ? '#FBD4B4' : i === 7 ? '#F2DBDB' : '#D9D9D9';
      return i < 2 ? `<th style="background:${bg}">${esc(h)}</th>` : `<th class="v" style="background:${bg}"><span>${esc(h)}</span></th>`;
    }).join('');
    const body = rows.map((s, row) => {
      const grades = Array.from({ length: 15 }, (_, i) => {
        const bg = i === 4 ? '#FBD4B4' : i === 5 ? '#F2DBDB' : i === 9 || i === 12 ? '#F2F2F2' : '#fff';
        const value = esc(s.grades?.[i] || '');
        return `<td class="grade" style="background:${bg}"><span class="grade-value">${value}</span></td>`;
      }).join('');
      return `<tr class="student"><td class="num">${page * rowsPerPage + row + 1}</td><td class="name">${esc(s.name)}</td>${grades}</tr>`;
    }).join('');
    const signCells = Array.from({ length: 15 }, (_, i) => `<td style="background:${i === 4 ? '#FBD4B4' : i === 5 ? '#F2DBDB' : '#F2F2F2'}"></td>`).join('');
    const sign = (label: string) => `<tr class="sign"><td colspan="2">${esc(label)}</td>${signCells}</tr>`;
    const title = page === 0 ? `<p class="title">${esc(MONTHLY_GRADES_TITLE)}</p>` : `<p class="title">${esc(MONTHLY_GRADES_TITLE)} — تكملة</p>`;
    return `<section class="sheet">${title}<p class="subtitle">${esc(subtitle)}</p><table><colgroup><col class="c-num"><col class="c-name">${'<col class="c-grade">'.repeat(15)}</colgroup><thead><tr>${head}</tr></thead><tbody>${body}${sign('توقيع معلم المادة')}${sign('توقيع المدقق')}</tbody></table></section>`;
  }).join('');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(MONTHLY_GRADES_TITLE)}</title><style>${CSS}</style></head><body>${sheets}</body></html>`;
}
