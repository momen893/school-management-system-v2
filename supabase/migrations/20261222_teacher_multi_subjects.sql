-- One teacher can teach several subjects, with class/section assignments scoped to each subject.
CREATE TABLE IF NOT EXISTS public.sm_teacher_subjects (
  school_id text NOT NULL REFERENCES public.sm_schools(id) ON DELETE CASCADE,
  teacher_id text NOT NULL REFERENCES public.sm_teachers(id) ON DELETE CASCADE,
  subject_key text NOT NULL,
  classes text[] NOT NULL DEFAULT '{}'::text[],
  created_at timestamptz DEFAULT now(),
  CONSTRAINT sm_teacher_subjects_pkey PRIMARY KEY (school_id, teacher_id, subject_key)
);
CREATE INDEX IF NOT EXISTS sm_teacher_subjects_teacher_idx
  ON public.sm_teacher_subjects (school_id, teacher_id);
ALTER TABLE public.sm_teacher_subjects ENABLE ROW LEVEL SECURITY;

-- Backfill the existing one-subject teacher records without changing teachers or timetable entries.
INSERT INTO public.sm_teacher_subjects (school_id, teacher_id, subject_key, classes, created_at)
SELECT school_id, id, subject, COALESCE(classes, '{}'::text[]), created_at
FROM public.sm_teachers
WHERE subject IS NOT NULL AND btrim(subject) <> ''
ON CONFLICT (school_id, teacher_id, subject_key) DO NOTHING;
