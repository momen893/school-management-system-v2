export const MONTHLY_GRADES_TITLE = 'ÙØ§Ø¦ÙØ© Ø§ÙØ¯Ø±Ø¬Ø§Øª Ø§ÙØ´ÙØ±ÙØ© ÙÙØ¹Ø§Ù Ø§ÙØ¯Ø±Ø§Ø³Ù (2025/2026)';

export const MONTHLY_GRADES_HEADERS = [
  'Øª',
  'Ø§Ø³Ù Ø§ÙØªÙÙÙØ°',
  'ØªØ´Ø±ÙÙ Ø§ÙØ£ÙÙ',
  'ØªØ´Ø±ÙÙ Ø§ÙØ«Ø§ÙÙ',
  'ÙØ§ÙÙÙ Ø§ÙØ£ÙÙ',
  'ÙØ§ÙÙÙ Ø§ÙØ«Ø§ÙÙ',
  'ÙØ¹Ø¯Ù Ø§ÙÙØµÙ Ø§ÙØ£ÙÙ',
  'ÙØµÙ Ø§ÙØ³ÙØ©',
  'Ø´Ø¨Ø§Ø·',
  'Ø£Ø°Ø§Ø±',
  'ÙÙØ³Ø§Ù',
  'ÙØ¹Ø¯Ù Ø§ÙÙØµÙ Ø§ÙØ«Ø§ÙÙ',
  'ÙØ¹Ø¯Ù Ø§ÙØ³Ø¹Ù Ø§ÙØ³ÙÙÙ',
  'Ø§ÙØ£ÙØªØ­Ø§Ù Ø§ÙÙÙØ§Ø¦Ù',
  'Ø§ÙØ¯Ø±Ø¬Ø© Ø§ÙÙÙØ§Ø¦ÙØ©',
  'Ø§ÙØ¯ÙØ± Ø§ÙØ«Ø§ÙÙ',
  'Ø§ÙØ¯Ø±Ø¬Ø© Ø§ÙØ£Ø®ÙØ±Ø©',
] as const;

export type MonthlyGradeStudent = {
  id: string;
  name: string;
  grades: string[];
};

const escapeHtml = (value: unknown) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const gradeBackground = (index: number) => {
  if (index === 4) return '#FBD4B4';
  if (index === 5) return '#F2DBDB';
  if (index === 9 || index === 12) return '#F2F2F2';
  return '#FFFFFF';
};

const styles = `
@page { size: A4 landscape; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; direction: rtl; color: #111827; font-family: Arial, Tahoma, sans-serif; }
body { background: #e5e7eb; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sheet {
  width: 1122px; height: 794px; padding: 12px 30px 10px; margin: 16px auto;
  background: #fff; overflow: hidden; position: relative; page-break-after: always; break-after: page;
}
.sheet:last-child { page-break-after: auto; break-after: auto; }
.title { margin: 0 0 4px; text-align: center; font-size: 17px; line-height: 1.1; font-weight: 800; color: #A87979; }
.subtitle { min-height: 18px; margin: 0 0 5px; text-align: right; font-size: 10px; line-height: 1.2; white-space: pre-wrap; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; direction: rtl; }
col.num { width: 34px; }
col.name { width: 170px; }
col.grade { width: 57.2px; }
th, td { border: 1.5px solid #171717; padding: 0; }
thead th { height: 76px; background: #D9D9D9; text-align: center; vertical-align: middle; font-size: 9px; font-weight: 800; padding: 2px 1px; }
thead th.vertical span { display: inline-block; writing-mode: vertical-rl; transform: rotate(180deg); line-height: 1.1; white-space: nowrap; }
tbody tr.student { height: 17px; }
tbody td { height: 17px; vertical-align: middle; }
td.number { background: #F2F2F2; text-align: center; font-size: 10px; font-weight: 700; line-height: 1; }
td.student-name { background: #F2F2F2; text-align: right; padding: 0 5px; font-size: 9px; line-height: 1.05; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
td.grade { text-align: center; font-family: Arial, Tahoma, sans-serif; font-size: 10px; font-weight: 700; line-height: 1; white-space: nowrap; vertical-align: middle; }
.grade-number { display: inline-block; direction: ltr; unicode-bidi: isolate; text-align: center; line-height: 1; font-variant-numeric: tabular-nums lining-nums; }
.signature td { height: 22px; background: #F2F2F2; font-size: 9px; font-weight: 700; vertical-align: middle; text-align: right; padding: 0 10px; }
@media print {
  html, body { width: 297mm; height: 210mm; background: #fff; }
  .sheet { width: 297mm; height: 210mm; margin: 0; padding: 3mm 8mm; }
}
`;

export function buildMonthlyGradesHtml(students: MonthlyGradeStudent[] = [], subtitle = ''): string {
  const perPage = 25;
  const pageCount = Math.max(1, Math.ceil(students.length / perPage));
  const pages = Array.from({ length: pageCount }, (_, pageIndex) => {
    const pageStudents = students.slice(pageIndex * perPage, (pageIndex + 1) * perPage);
    const header = MONTHLY_GRADES_HEADERS.map((label, index) => {
      const background = index === 6 ? '#FBD4B4' : index === 7 ? '#F2DBDB' : '#D9D9D9';
      const content = index < 2
        ? escapeHtml(label)
        : `<span>${escapeHtml(label)}</span>`;
      return `<th class="${index > 1 ? 'vertical' : ''}" style="background:${background}">${content}</th>`;
    }).join('');

    const rows = pageStudents.map((student, rowIndex) => {
      const gradeCells = Array.from({ length: 15 }, (_, gradeIndex) => {
        const value = escapeHtml(student.grades?.[gradeIndex] ?? '');
        return `<td class="grade" style="background:${gradeBackground(gradeIndex)}"><span class="grade-number">${value}</span></td>`;
      }).join('');
      return `<tr class="student">
        <td class="number">${pageIndex * perPage + rowIndex + 1}</td>
        <td class="student-name">${escapeHtml(student.name)}</td>
        ${gradeCells}
      </tr>`;
    }).join('');

    const signatureCells = Array.from({ length: 15 }, (_, index) =>
      `<td style="background:${gradeBackground(index)}"></td>`,
    ).join('');
    const signatureRow = (label: string) =>
      `<tr class="signature"><td colspan="2">${escapeHtml(label)}</td>${signatureCells}</tr>`;

    return `<section class="sheet">
      <h1 class="title">${escapeHtml(MONTHLY_GRADES_TITLE)}${pageIndex ? ' â ØªÙÙÙØ©' : ''}</h1>
      <div class="subtitle">${escapeHtml(subtitle)}</div>
      <table>
        <colgroup><col class="num"><col class="name">${'<col class="grade">'.repeat(15)}</colgroup>
        <thead><tr>${header}</tr></thead>
        <tbody>${rows}${signatureRow('ØªÙÙÙØ¹ ÙØ¹ÙÙ Ø§ÙÙØ§Ø¯Ø©')}${signatureRow('ØªÙÙÙØ¹ Ø§ÙÙØ¯ÙÙ')}</tbody>
      </table>
    </section>`;
  }).join('');

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(MONTHLY_GRADES_TITLE)}</title>
<style>${styles}</style>
</head>
<body>${pages}</body>
</html>`;
}
