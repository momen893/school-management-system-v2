import type { ClassRow, Conflict, Entry, Teacher } from './types';
import { DAYS, sectionLabel } from './constants';

type Slot = { id: number; class_id: string; teacher_id: string; day: string; period: number };

const key = (e: Slot) => `${e.teacher_id}|${e.day}|${Number(e.period)}`;

export function classFullLabel(c?: ClassRow) {
  if (!c) return 'صف محذوف';
  return `الصف ${c.grade} – الشعبة ${sectionLabel(c.section)}`;
}

export function detectPairs(entries: Slot[]) {
  const groups = new Map<string, Slot[]>();
  for (const e of entries) {
    if (!e.teacher_id) continue;
    const k = key(e);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(e);
  }
  const pairs: { first: Slot; second: Slot }[] = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const s = [...list].sort((a, b) => a.id - b.id);
    for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) pairs.push({ first: s[i], second: s[j] });
  }
  return pairs;
}

export function checkProposed(existing: Slot[], proposed: Slot[], removed: Set<number>) {
  const kept = existing.filter((e) => !removed.has(e.id));
  const pairs: { first: Slot; second: Slot }[] = [];
  proposed.forEach((p, idx) => {
    if (!p.teacher_id) return;
    const k = key(p);
    for (const e of kept) if (e.id !== p.id && key(e) === k) pairs.push({ first: e, second: p });
    for (let j = idx + 1; j < proposed.length; j++) if (proposed[j].teacher_id && key(proposed[j]) === k) pairs.push({ first: p, second: proposed[j] });
  });
  return pairs;
}

export function describe(pairs: { first: Slot; second: Slot }[], classes: ClassRow[], teachers: Teacher[]): Conflict[] {
  const cMap = new Map(classes.map((c) => [c.id, c]));
  const tMap = new Map(teachers.map((t) => [t.id, t]));
  return pairs.map(({ first, second }) => {
    const name = tMap.get(first.teacher_id)?.name || 'مدرس محذوف';
    const c1 = classFullLabel(cMap.get(first.class_id));
    const c2 = classFullLabel(cMap.get(second.class_id));
    return {
      teacher_id: first.teacher_id,
      teacher_name: name,
      day: first.day,
      day_order: DAYS.indexOf(first.day),
      period: Number(first.period),
      first_entry_id: first.id > 0 ? first.id : null,
      second_entry_id: second.id > 0 ? second.id : null,
      first_class_id: first.class_id,
      first_class_name: c1,
      second_class_id: second.class_id,
      second_class_name: c2,
      reason: 'المدرس مُسند إلى صفين/شعبتين مختلفتين في اليوم نفسه ورقم الحصة نفسه',
      message: `تعارض: المدرس «${name}» لديه حصة يوم ${first.day} – الحصة ${Number(first.period)} في ${c1}، ولا يمكن إسناده إلى ${c2} في اليوم والحصة نفسيهما.`,
    };
  });
}

export function findAllConflicts(entries: Entry[], classes: ClassRow[], teachers: Teacher[]) {
  return describe(detectPairs(entries), classes, teachers);
}
