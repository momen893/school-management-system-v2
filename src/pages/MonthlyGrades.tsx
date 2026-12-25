import { useEffect, useMemo, useState } from 'react';
import { Download, FileDown, Printer, Plus, Save, Trash2 } from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import {
  buildMonthlyGradesHtml,
  MONTHLY_GRADES_HEADERS,
  MONTHLY_GRADES_TITLE,
  type MonthlyGradeStudent,
} from '../lib/monthlyGrades';
import { downloadMonthlyGradesPdf } from '../lib/monthlyGradesPdf';
import { printHtml } from '../lib/print';
import { useData } from '../contexts/DataContext';
import { sectionLabel } from '../lib/constants';

const STORAGE_KEY = 'monthly_grades_data';
const emptyStudent = (): MonthlyGradeStudent => ({
  id: crypto.randomUUID(),
  name: '',
  grades: Array(15).fill(''),
});

export default function MonthlyGrades() {
  const toast = useToast();
  const { data, schoolName } = useData();
  const [teacherId, setTeacherId] = useState('');
  const [subjectKey, setSubjectKey] = useState('');
  const [classId, setClassId] = useState('');
  const [students, setStudents] = useState<MonthlyGradeStudent[]>([]);
  const [gradeSheets, setGradeSheets] = useState<Record<string, MonthlyGradeStudent[]>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    let active = true;
    api<Record<string, unknown>>('/api/settings')
      .then((settings) => {
        if (!active) return;
        const saved = settings[STORAGE_KEY];
        if (typeof saved === 'string') {
          try {
            const parsed = JSON.parse(saved);
            const normalizeStudents = (items: any[]) => items.map((student: any) => ({
              id: String(student.id || crypto.randomUUID()),
              name: String(student.name || ''),
              grades: Array.from({ length: 15 }, (_, index) => String(student.grades?.[index] ?? '')),
            }));
            const selectedClassId = typeof parsed.classId === 'string' ? parsed.classId : '';
            const sheets: Record<string, MonthlyGradeStudent[]> = {};
            if (parsed.sheets && typeof parsed.sheets === 'object' && !Array.isArray(parsed.sheets)) {
              Object.entries(parsed.sheets).forEach(([key, value]) => {
                if (Array.isArray(value)) sheets[key] = normalizeStudents(value);
              });
            } else if (Array.isArray(parsed.students)) {
              // Migrate the previous single list into its saved class; preserve unassigned legacy data.
              sheets[selectedClassId || '__unassigned__'] = normalizeStudents(parsed.students);
            }
            setGradeSheets(sheets);
            if (typeof parsed.teacherId === 'string') setTeacherId(parsed.teacherId);
            if (typeof parsed.subjectKey === 'string') setSubjectKey(parsed.subjectKey);
            setClassId(selectedClassId);
            setStudents(selectedClassId ? (sheets[selectedClassId] || Array.from({ length: 25 }, () => emptyStudent())) : []);
          } catch {
            toast('تعذر قراءة البيانات المحفوظة للقائمة', 'error');
          }
        } else {
          setGradeSheets({});
          setStudents([]);
        }
      })
      .catch((error: unknown) => toast(error instanceof Error ? error.message : 'ØªØ¹Ø°Ø± ØªØ­ÙÙÙ ÙØ§Ø¦ÙØ© Ø§ÙØ¯Ø±Ø¬Ø§Øª', 'error'))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const updateStudent = (id: string, patch: Partial<MonthlyGradeStudent>) => {
    setStudents((current) => current.map((student) => student.id === id ? { ...student, ...patch } : student));
    setDirty(true);
  };

  const updateGrade = (id: string, gradeIndex: number, value: string) => {
    setStudents((current) => current.map((student) => {
      if (student.id !== id) return student;
      const grades = [...student.grades];
      grades[gradeIndex] = value;
      return { ...student, grades };
    }));
    setDirty(true);
  };

  const addStudent = () => {
    setStudents((current) => [...current, emptyStudent()]);
    setDirty(true);
  };

  const deleteStudent = (id: string) => {
    setStudents((current) => current.filter((student) => student.id !== id));
    setDirty(true);
  };

  const save = async () => {
    if (!classId) {
      toast('اختَر الصف والشعبة أولاً حتى تنحفظ القائمة بمكانها الصحيح', 'error');
      return;
    }
    const nextSheets = { ...gradeSheets, [classId]: students };
    setSaving(true);
    try {
      await api('/api/settings', {
        method: 'PUT',
        body: { [STORAGE_KEY]: JSON.stringify({ version: 2, sheets: nextSheets, students, teacherId, subjectKey, classId }) },
      });
      setGradeSheets(nextSheets);
      setDirty(false);
      toast('تم حفظ قائمة هذا الصف والشعبة بشكل مستقل', 'success');
    } catch (error: unknown) {
      toast(error instanceof Error ? error.message : 'تعذر حفظ قائمة الدرجات', 'error');
    } finally {
      setSaving(false);
    }
  };

  const changeClass = async (nextClassId: string) => {
    // Save pending edits to the current class before switching to another class.
    let nextSheets = gradeSheets;
    if (classId && dirty) {
      nextSheets = { ...gradeSheets, [classId]: students };
      setSaving(true);
      try {
        await api('/api/settings', {
          method: 'PUT',
          body: { [STORAGE_KEY]: JSON.stringify({ version: 2, sheets: nextSheets, students, teacherId, subjectKey, classId }) },
        });
        setGradeSheets(nextSheets);
      } catch (error: unknown) {
        toast(error instanceof Error ? error.message : 'تعذر حفظ القائمة الحالية قبل التبديل', 'error');
        setSaving(false);
        return;
      } finally {
        setSaving(false);
      }
    }
    setClassId(nextClassId);
    setStudents(nextClassId ? (nextSheets[nextClassId] || Array.from({ length: 25 }, () => emptyStudent())) : []);
    setDirty(false);
  };

  const selectedTeacher = data.teachers.find((teacher) => teacher.id === teacherId);
  const teacherAssignments = selectedTeacher
    ? (selectedTeacher.assignments?.length ? selectedTeacher.assignments : [{ subject: selectedTeacher.subject, classes: selectedTeacher.classes || [] }])
    : [];
  const availableSubjects = data.subjects.filter((subject) => !selectedTeacher || teacherAssignments.some((assignment) => assignment.subject === subject.key));
  const availableClasses = data.classes.filter((cls) => !selectedTeacher || teacherAssignments.some((assignment) =>
    (!subjectKey || assignment.subject === subjectKey) && (!assignment.classes?.length || assignment.classes.includes(cls.id)),
  ));
  const subtitle = useMemo(() => {
    const teacherName = data.teachers.find((teacher) => teacher.id === teacherId)?.name || 'غير محدد';
    const subjectName = data.subjects.find((subject) => subject.key === subjectKey)?.label || 'غير محددة';
    const selectedClass = data.classes.find((cls) => cls.id === classId);
    const className = selectedClass ? `الصف ${selectedClass.grade} / ${sectionLabel(selectedClass.section)}` : 'غير محدد';
    return `${schoolName}     المدرس: ${teacherName}     المادة: ${subjectName}     الشعبة: ${className}`;
  }, [data.teachers, data.subjects, data.classes, teacherId, subjectKey, classId, schoolName]);

  const html = useMemo(() => buildMonthlyGradesHtml(students, subtitle), [students, subtitle]);

  const downloadWord = () => {
    const blob = new Blob(['\\ufeff', html], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'ÙØ§Ø¦ÙØ©-Ø§ÙØ¯Ø±Ø¬Ø§Øª-Ø§ÙØ´ÙØ±ÙØ©.doc';
    anchor.click();
    URL.revokeObjectURL(url);
    toast('ØªÙ ØªØ¬ÙÙØ² ÙÙÙ Word', 'success');
  };

  const downloadPdf = async () => {
    setPdfBusy(true);
    try {
      await downloadMonthlyGradesPdf(html);
      toast('ØªÙ ØªÙØ²ÙÙ ÙÙÙ PDF', 'success');
    } catch (error: unknown) {
      toast(error instanceof Error ? error.message : 'ØªØ¹Ø°Ø± ØªÙØ²ÙÙ ÙÙÙ PDF', 'error');
    } finally {
      setPdfBusy(false);
    }
  };

  const print = () => {
    printHtml(html).catch((error: unknown) =>
      toast(error instanceof Error ? error.message : 'ØªØ¹Ø°Ø± Ø§ÙØ·Ø¨Ø§Ø¹Ø©', 'error'),
    );
  };

  return (
    <div dir="rtl" className="space-y-5">
      <header>
        <h1 className="mb-2 text-2xl font-bold sm:text-3xl">ÙØ§Ø¦ÙØ© Ø§ÙØ¯Ø±Ø¬Ø§Øª Ø§ÙØ´ÙØ±ÙØ©</h1>
        <p className="text-sm text-slate-400">{MONTHLY_GRADES_TITLE} â Ø¬Ø¯ÙÙ ÙØ§Ø¨Ù ÙÙØªØ­Ø±ÙØ± ÙØ§ÙØ­ÙØ¸</p>
      </header>

      <section className="card card-static rounded-2xl p-4 sm:p-5">
        <label className="mb-3 block text-sm font-semibold">معلومات القائمة — اختَر من بيانات المدرسة</label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="block text-sm text-slate-300">المدرّس
            <select value={teacherId} onChange={(event) => { setTeacherId(event.target.value); setSubjectKey(''); setDirty(true); }} className="form-input form-select mt-1 w-full">
              <option value="">اختَر المدرّس</option>
              {data.teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.name}</option>)}
            </select>
          </label>
          <label className="block text-sm text-slate-300">المادة
            <select value={subjectKey} onChange={(event) => { setSubjectKey(event.target.value); setDirty(true); }} className="form-input form-select mt-1 w-full">
              <option value="">اختَر المادة</option>
              {availableSubjects.map((subject) => <option key={subject.key} value={subject.key}>{subject.label}</option>)}
            </select>
          </label>
          <label className="block text-sm text-slate-300">الصف والشعبة
            <select value={classId} onChange={(event) => { void changeClass(event.target.value); }} disabled={saving || loading} className="form-input form-select mt-1 w-full">
              <option value="">اختَر الصف والشعبة</option>
              {availableClasses.map((cls) => <option key={cls.id} value={cls.id}>{cls.name || `الصف ${cls.grade} ${sectionLabel(cls.section)}`}</option>)}
            </select>
          </label>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={addStudent} disabled={!classId || loading || saving} className="btn-primary flex items-center gap-2 rounded-xl px-4 py-3 font-semibold text-white">
            <Plus className="h-5 w-5" /> Ø¥Ø¶Ø§ÙØ© ØªÙÙÙØ°
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving || loading || !dirty || !classId}
            className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <Save className="h-5 w-5" /> {saving ? 'Ø¬Ø§Ø±Ù Ø§ÙØ­ÙØ¸...' : 'Ø­ÙØ¸ Ø§ÙØªØºÙÙØ±Ø§Øª'}
          </button>
          <button type="button" onClick={downloadWord} className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-3 font-semibold text-white hover:bg-blue-500">
            <Download className="h-5 w-5" /> ØªÙØ²ÙÙ Word
          </button>
          <button
            type="button"
            disabled={pdfBusy || loading}
            onClick={downloadPdf}
            className="flex items-center gap-2 rounded-xl bg-slate-700 px-4 py-3 font-semibold text-white hover:bg-slate-600 disabled:opacity-50"
          >
            <FileDown className="h-5 w-5" /> {pdfBusy ? 'Ø¬Ø§Ø±Ù ØªØ¬ÙÙØ² PDF...' : 'ØªÙØ²ÙÙ PDF'}
          </button>
          <button type="button" onClick={print} className="flex items-center gap-2 rounded-xl bg-slate-700 px-4 py-3 font-semibold text-white hover:bg-slate-600">
            <Printer className="h-5 w-5" /> Ø·Ø¨Ø§Ø¹Ø©
          </button>
        </div>

        <p className="mt-3 text-xs text-slate-400">Ø§ÙÙØ§Ø¦ÙØ© ØªØ¨Ø¯Ø£ ÙØ§Ø±ØºØ©. Ø£Ø¶Ù Ø£Ø³ÙØ§Ø¡ Ø§ÙØªÙØ§ÙÙØ° ÙØ¯Ø±Ø¬Ø§ØªÙÙØ Ø«Ù Ø§Ø¶ØºØ· Â«Ø­ÙØ¸ Ø§ÙØªØºÙÙØ±Ø§ØªÂ» Ø­ØªÙ ØªØ¨ÙÙ ÙØ­ÙÙØ¸Ø© Ø¨Ø­Ø³Ø§Ø¨ Ø§ÙÙØ¯Ø±Ø³Ø©.</p>
        {dirty && <p className="mt-2 text-sm text-amber-300">ØªÙØ¬Ø¯ ØªØºÙÙØ±Ø§Øª ØºÙØ± ÙØ­ÙÙØ¸Ø©.</p>}
      </section>

      <section className="card card-static overflow-hidden rounded-2xl p-3 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-white">Ø¬Ø¯ÙÙ Ø§ÙØ¯Ø±Ø¬Ø§Øª</h2>
            <p className="text-xs text-slate-400">Ø§Ø³Ø­Ø¨ Ø§ÙØ¬Ø¯ÙÙ Ø£ÙÙÙØ§Ù Ø­ØªÙ ØªØ´ÙÙ ÙÙ Ø­ÙÙÙ Ø§ÙØ¯Ø±Ø¬Ø§Øª.</p>
          </div>
          <span className="rounded-lg bg-slate-800 px-3 py-1 text-xs text-slate-300">{students.length} ØªÙÙÙØ°</span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-slate-400">Ø¬Ø§Ø±Ù ØªØ­ÙÙÙ Ø§ÙØ¨ÙØ§ÙØ§Øª...</div>
        ) : !classId ? (
          <div className="rounded-xl border border-dashed border-slate-600 p-10 text-center text-slate-400">اختَر الصف والشعبة حتى تظهر قائمتهم المستقلة.</div>
        ) : students.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-600 p-10 text-center text-slate-400">
            ÙØ§ÙÙ Ø£Ø³ÙØ§Ø¡ Ø¨Ø§ÙØ¬Ø¯ÙÙ Ø­Ø§ÙÙØ§Ù. Ø§Ø¶ØºØ· Â«Ø¥Ø¶Ø§ÙØ© ØªÙÙÙØ°Â» Ø­ØªÙ ØªØ¨Ø¯Ù.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-300 bg-white">
            <table className="w-full min-w-[1250px] border-collapse text-center text-black" dir="rtl">
              <colgroup>
                <col style={{ width: 42 }} />
                <col style={{ width: 190 }} />
                {Array.from({ length: 15 }, (_, index) => <col key={index} style={{ width: 68 }} />)}
              </colgroup>
              <thead>
                <tr>
                  {MONTHLY_GRADES_HEADERS.map((label, index) => (
                    <th
                      key={label}
                      className="border border-black bg-[#D9D9D9] p-1 text-xs font-bold"
                      style={{
                        height: 120,
                        minWidth: index === 0 ? 42 : index === 1 ? 190 : 68,
                        background: index === 6 ? '#FBD4B4' : index === 7 ? '#F2DBDB' : '#D9D9D9',
                        verticalAlign: 'middle',
                      }}
                    >
                      <span className={index > 1 ? 'inline-block [writing-mode:vertical-rl] rotate-180 whitespace-nowrap' : ''}>{label}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {students.map((student, studentIndex) => (
                  <tr key={student.id} className="h-11 bg-white">
                    <td className="border border-black bg-[#F2F2F2] p-1 text-sm font-bold">{studentIndex + 1}</td>
                    <td className="border border-black bg-[#F2F2F2] p-1">
                      <div className="flex items-center gap-1">
                        <input
                          value={student.name}
                          onChange={(event) => updateStudent(student.id, { name: event.target.value })}
                          placeholder="Ø§Ø³Ù Ø§ÙØªÙÙÙØ°"
                          aria-label="Ø§Ø³Ù Ø§ÙØªÙÙÙØ°"
                          className="min-w-0 flex-1 bg-transparent p-2 text-right text-sm outline-none focus:bg-blue-50"
                        />
                        <button type="button" title="Ø­Ø°Ù Ø§ÙØªÙÙÙØ°" aria-label="Ø­Ø°Ù Ø§ÙØªÙÙÙØ°" onClick={() => deleteStudent(student.id)} className="rounded p-2 text-red-600 hover:bg-red-50">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                    {student.grades.map((grade, gradeIndex) => (
                      <td
                        key={gradeIndex}
                        className="border border-black p-0"
                        style={{ background: gradeIndex === 4 ? '#FBD4B4' : gradeIndex === 5 ? '#F2DBDB' : gradeIndex === 9 || gradeIndex === 12 ? '#F2F2F2' : '#fff' }}
                      >
                        <input
                          value={grade}
                          onChange={(event) => updateGrade(student.id, gradeIndex, event.target.value)}
                          inputMode="decimal"
                          aria-label={`${MONTHLY_GRADES_HEADERS[gradeIndex + 2]} â ${student.name || studentIndex + 1}`}
                          className="h-11 w-full min-w-[58px] bg-transparent px-1 text-center text-sm font-semibold tabular-nums outline-none focus:bg-blue-50"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
