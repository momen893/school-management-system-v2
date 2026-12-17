export const DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'];

export const PERIODS = [
  { num: 1, time: '8:00 - 8:45' },
  { num: 2, time: '8:50 - 9:35' },
  { num: 3, time: '9:55 - 10:40' },
  { num: 4, time: '10:45 - 11:30' },
  { num: 5, time: '11:45 - 12:30' },
  { num: 6, time: '12:40 - 1:25' },
];

export const GRADES = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس'];

export const SECTIONS = [
  { value: 'A', label: 'أ' },
  { value: 'B', label: 'ب' },
  { value: 'C', label: 'ج' },
  { value: 'D', label: 'د' },
];

export const sectionLabel = (s: string) => SECTIONS.find((x) => x.value === s)?.label || s;
export const gradeNumber = (g: string) => String(GRADES.indexOf(g) + 1 || '•');

export const SLOTS_PER_WEEK = DAYS.length * PERIODS.length;

export const SUBJECT_COLOR_CHOICES = ['#ef4444', '#3b82f6', '#10b981', '#a855f7', '#f59e0b', '#ec4899', '#14b8a6', '#8b5cf6', '#06b6d4', '#f97316', '#84cc16', '#64748b'];

export function academicYear(d = new Date()) {
  const y = d.getFullYear();
  return d.getMonth() >= 7 ? `${y} / ${y + 1}` : `${y - 1} / ${y}`;
}

export function formatDateAr(d = new Date()) {
  return d.toLocaleDateString('ar-EG-u-nu-latn', { year: 'numeric', month: 'long', day: 'numeric' });
}

export function formatHijri(d = new Date()) {
  try {
    return d.toLocaleDateString('ar-SA-u-ca-islamic-umalqura-nu-latn', { year: 'numeric', month: 'long', day: 'numeric' });
  } catch {
    return '';
  }
}

export const ROLE_LABELS: Record<string, string> = { principal: 'مدير المدرسة', deputy: 'وكيل المدرسة', teacher: 'مدرس' };

export const PERM_LABELS: Record<string, { label: string; desc: string }> = {
  manage_teachers: { label: 'إدارة المدرسين', desc: 'إضافة وتعديل وحذف المدرسين' },
  manage_classes: { label: 'إدارة الصفوف والشعب', desc: 'إضافة وتعديل وحذف الصفوف' },
  manage_subjects: { label: 'إدارة المواد', desc: 'إضافة وتعديل وحذف المواد' },
  manage_schedule: { label: 'تعديل الجداول', desc: 'إضافة ونقل وحذف الحصص' },
  view_all: { label: 'عرض جميع الجداول', desc: 'رؤية بيانات وجداول كل المدرسين والصفوف' },
  export: { label: 'التصدير والطباعة', desc: 'تصدير الجداول PDF وطباعتها' },
  backup: { label: 'النسخ الاحتياطي', desc: 'تنزيل النسخ الاحتياطية (الاستعادة للمدير فقط)' },
  manage_settings: { label: 'إعدادات المدرسة', desc: 'تعديل اسم المدرسة والعام الدراسي' },
};
