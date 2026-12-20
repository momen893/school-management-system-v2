-- Preserve any additional subjects already present in existing timetable entries.
INSERT INTO public.sm_teacher_subjects (school_id, teacher_id, subject_key, classes, created_at)
SELECT e.school_id, e.teacher_id, e.subject, array_agg(DISTINCT e.class_id), now()
FROM public.sm_entries e
LEFT JOIN public.sm_teacher_subjects ts
  ON ts.school_id = e.school_id AND ts.teacher_id = e.teacher_id AND ts.subject_key = e.subject
WHERE e.subject IS NOT NULL AND btrim(e.subject) <> '' AND ts.teacher_id IS NULL
GROUP BY e.school_id, e.teacher_id, e.subject
ON CONFLICT (school_id, teacher_id, subject_key) DO NOTHING;
