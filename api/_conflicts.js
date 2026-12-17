// Pure conflict-detection logic (no DB access) — shared by every API route that writes schedules.
import { DAYS, classFullLabel } from './_shared.js';

const slotKey = (e) => `${e.teacher_id}|${e.day}|${Number(e.period)}`;

/**
 * Scan a full list of schedule entries and return every pair of entries where the
 * same teacher is booked in two different classes/sections at the same day + period.
 */
export function detectConflicts(entries) {
  const groups = new Map();
  for (const e of entries) {
    if (!e.teacher_id) continue;
    const k = slotKey(e);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  const pairs = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => Number(a.id) - Number(b.id));
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        pairs.push({ first: sorted[i], second: sorted[j] });
      }
    }
  }
  return pairs;
}

/**
 * Check proposed entries against the existing schedule.
 * existing   – all entries currently in DB
 * proposed   – entries about to be written ({id, class_id, teacher_id, day, period})
 * removedIds – ids of existing entries that will be replaced/removed by this write
 */
export function checkProposed(existing, proposed, removedIds = new Set()) {
  const kept = existing.filter((e) => !removedIds.has(e.id));
  const pairs = [];
  proposed.forEach((p, idx) => {
    if (!p.teacher_id) return;
    const k = slotKey(p);
    for (const e of kept) {
      if (e.id === p.id) continue;
      if (slotKey(e) === k) pairs.push({ first: e, second: p });
    }
    for (let j = idx + 1; j < proposed.length; j++) {
      const q = proposed[j];
      if (q.teacher_id && slotKey(q) === k) pairs.push({ first: p, second: q });
    }
  });
  return pairs;
}

export function describePairs(pairs, classes, teachers) {
  const cMap = new Map(classes.map((c) => [c.id, c]));
  const tMap = new Map(teachers.map((t) => [t.id, t]));
  return pairs.map(({ first, second }) => {
    const teacher = tMap.get(first.teacher_id);
    const c1 = cMap.get(first.class_id);
    const c2 = cMap.get(second.class_id);
    const teacherName = teacher?.name || 'مدرس محذوف';
    const sameClass = first.class_id === second.class_id;
    const reason = sameClass
      ? 'المدرس مسجل مرتين في نفس الصف والشعبة في الوقت نفسه'
      : 'المدرس مُسند إلى صفين/شعبتين مختلفتين في اليوم نفسه ورقم الحصة نفسه';
    return {
      teacher_id: first.teacher_id,
      teacher_name: teacherName,
      day: first.day,
      day_order: DAYS.indexOf(first.day),
      period: Number(first.period),
      first_entry_id: first.id > 0 ? first.id : null,
      second_entry_id: second.id > 0 ? second.id : null,
      first_class_id: first.class_id,
      first_class_name: classFullLabel(c1),
      second_class_id: second.class_id,
      second_class_name: classFullLabel(c2),
      reason,
      message: `تعارض: المدرس «${teacherName}» لديه حصة يوم ${first.day} – الحصة ${Number(first.period)} في ${classFullLabel(c1)}، ولا يمكن إسناده إلى ${classFullLabel(c2)} في اليوم والحصة نفسيهما.`,
    };
  });
}
