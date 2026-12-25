export const MONTHLY_GRADES_TITLE = 'قائمة الدرجات الشهرية للعام الدراسي  (2025/2026)';

export const MONTHLY_GRADES_HEADERS = [
  'ت',
  'اسم التلميذ',
  'تشرين الأول',
  'تشرين الثاني',
  'كانون الأول',
  'كانون الثاني',
  'معدل الفصل الأول',
  'نصف السنة',
  'شباط',
  'أذار',
  'نيسان',
  'معدل الفصل الثاني',
  'معدل السعي السنوي',
  'الأمتحان النهائي',
  'الدرجة النهائية',
  'الدور الثاني',
  'الدرجة الأخيرة',
];

const SUBTITLES = [
  '  معلم المادة : هند احمد عبدالقادر             المادة :  الاسلامية      الصف والشعبة : الخامس ( أ ) ',
  ' معلم المادة : هند احمد عبدالقادر          المادة :  الاسلامية        الصف والشعبة : الخامس ( أ )',
  'معلم المادة : هند احمد عبدالقادر              المادة :  الاسلامية     الصف والشعبة : الخامس ( أ )',
];

const MONTHLY_GRADES_NAMES = [
  'ابراهيم صالح دحام روضان',
  'احمد حسين جادالله خلف',
  'احمد صالح جاسم حسين',
  'احمد ماجد محمود ابراهيم',
  'احمد نافع محمد محمود',
  'امير ذنون محمد يونس',
  'ايمن ذوالفقار سلمان علي',
  'حذيفة محمد شهاب عزيز',
  'حسام اكرم صلاح حسن',
  'حسن موسى سليمان اسماعيل',
  'حسن هاشم نزال شويخ',
  'حسين فتحي حسين علي',
  'حمد حامد سالم عبد ',
  'خضر احمد شهاب عزيز',
  'ريان فارس عباس فاضل',
  'زكريا عمر احمد علي ',
  'زياد لازم  يحيى احمد ',
  'ساراس يشار عبدالاله يونس',
  'سنان مصعب محمد ابراهيم',
  'شاهر محمد فليح ثروي',
  'عبدالرحمن احمد عبدالرحمن خضير ',
  'عبدالرحمن خضر ابراهيم جاسم',
  'علي حسين علي رمضان',
  'علي حسين نهر كسار ',
  'عمران يونس خضر عبطان',
  'فاروق جاسم محمد بكر',
  'كرار وليد عبدو محمد ',
  'محمد جاسم محمد ابراهيم',
  'محمد ذنون يونس حسين',
  'محمد محمود شكيب محمد',
  'مراد زياد جاسم ارفاعي',
  'مرتضى رعد خضر علي',
  'مصطفى عيد نحو شبلي',
  'مصطفى وعد فتحي اسماعيل ',
  'مصطفي كاظم بشير محمود',
  'ميسر حاتم جميل خلف',
  'نصر الله سليمان سلطان احمد ',
  'هاشم عماد محمد عطيه',
  'وسيم قصي محمد عبدالله',
  'وليد الياس خلف عيسى',
  'يوسف حسين محمد علي',
];

const TEACHER_SIGNS = [
  'معلمة المادة : التوقيع أسفل كل حقل فيه درجات',
  'معلم المادة :التوقيع أسفل كل حقل فيه درجات',
  'معلم المادة :التوقيع أسفل كل حقل فيه درجات',
];

const AUDITOR_SIGNS = [
  'المدقق :التوقيع أسفل كل حقل يدقق',
  'المدقق :التوقيع أسفل كل حقل يدقق',
  'المدقق :التوقيع أسفل كل حقل يدقق',
];

const ROWS_PER_TABLE = 25;
const TABLE_COUNT = 3;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const CSS = `
@page { size: A4 portrait; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; background: #e2e8f0; direction: rtl; color: #000; font-family: Arial, Tahoma, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sheet { width: 210mm; height: 297mm; padding: 2.5mm 12.7mm 10mm; background: #fff; margin: 6mm auto; box-shadow: 0 4px 20px rgba(0,0,0,.18); overflow: hidden; }
body.pdf .sheet { margin: 0; box-shadow: none; }
@media print { body { background: #fff; } .sheet { margin: 0; box-shadow: none; break-after: page; page-break-after: always; } .sheet:last-child { break-after: auto; page-break-after: auto; } }
.title { margin: 0 0 1mm; text-align: center; font-size: 20pt; font-weight: 700; color: #E5B8B7; line-height: 1.15; }
.subtitle { margin: 0 0 3mm; text-align: right; font-size: 16pt; font-weight: 400; color: #000; line-height: 1.2; white-space: pre; }
.subtitle.accent { font-weight: 700; color: #E5B8B7; }
.gap { margin: 0; height: 3mm; }
table { width: 185mm; border-collapse: collapse; table-layout: fixed; }
col.c-num { width: 10mm; }
col.c-name { width: 40mm; }
col.c-grade { width: 9mm; }
th, td { border: 1pt solid #000; padding: 0; }
thead th { height: 30.8mm; background: #D9D9D9; font-weight: 700; text-align: center; vertical-align: middle; }
thead th.c0 { font-size: 18pt; }
thead th.c1 { font-size: 20pt; }
thead th.v span { display: inline-block; writing-mode: vertical-rl; transform: rotate(180deg); font-size: 11pt; }
tbody tr.row td { height: 7mm; background: #fff; }
tbody tr.row td.c0 { background: #F2F2F2; font-size: 14pt; font-weight: 700; text-align: center; }
tbody tr.row td.c1 { background: #F2F2F2; font-size: 12pt; text-align: right; padding: 0 1mm; }
tbody tr.sign1 td { height: 22.77mm; }
tbody tr.sign2 td { height: 25.07mm; }
tbody tr.sign td { background: #F2F2F2; font-size: 12pt; font-weight: 700; text-align: right; vertical-align: top; padding: 1mm; }
`;

function tableHtml(index: number): string {
  const start = index * ROWS_PER_TABLE + 1;
  const a6 = index === 0 ? '#FBD4B4' : '#FABF8F';
  const a7 = '#F2DBDB';
  const head = `<tr>${MONTHLY_GRADES_HEADERS.map((h, ci) => {
    const bg = ci === 6 ? a6 : ci === 7 ? a7 : '#D9D9D9';
    return ci < 2
      ? `<th class="c${ci}" style="background:${bg}">${esc(h)}</th>`
      : `<th class="v" style="background:${bg}"><span>${esc(h)}</span></th>`;
  }).join('')}</tr>`;
  const gradeCells = Array.from({ length: 15 }, (_, k) => {
    const ci = k + 2;
    const bg = ci === 6 ? a6 : ci === 7 ? a7 : ci === 11 || ci === 14 ? '#F2F2F2' : '#FFFFFF';
    return `<td style="background:${bg}"></td>`;
  }).join('');
  const bodyRows = Array.from({ length: ROWS_PER_TABLE }, (_, r) => {
    const num = start + r;
    const name = MONTHLY_GRADES_NAMES[num - 1] || '';
    return `<tr class="row"><td class="c0">${num}</td><td class="c1">${esc(name)}</td>${gradeCells}</tr>`;
  }).join('');
  const sigGradeCells = Array.from({ length: 15 }, (_, k) => {
    const ci = k + 2;
    const bg = ci === 6 ? a6 : ci === 7 ? a7 : '#F2F2F2';
    return `<td style="background:${bg}"></td>`;
  }).join('');
  const signRow = (text: string, cls: string) =>
    `<tr class="${cls}"><td class="sig" colspan="2">${esc(text)}</td>${sigGradeCells}</tr>`;
  return `<table><colgroup><col class="c-num"><col class="c-name">${'<col class="c-grade">'.repeat(15)}</colgroup><thead>${head}</thead><tbody>${bodyRows}${signRow(TEACHER_SIGNS[index], 'sign1')}${signRow(AUDITOR_SIGNS[index], 'sign2')}</tbody></table>`;
}

export function buildMonthlyGradesHtml(): string {
  const sheets = Array.from({ length: TABLE_COUNT }, (_, i) => {
    const title = i === 0 ? `<p class="title">${esc(MONTHLY_GRADES_TITLE)}</p>` : '';
    const subtitleClass = i === 1 ? 'subtitle accent' : 'subtitle';
    return `<section class="sheet">${title}<p class="${subtitleClass}">${esc(SUBTITLES[i])}</p>${tableHtml(i)}<p class="gap"></p></section>`;
  }).join('');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(MONTHLY_GRADES_TITLE)}</title><style>${CSS}</style></head><body class="">${sheets}</body></html>`;
}
