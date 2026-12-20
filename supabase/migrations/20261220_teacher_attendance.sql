-- Additive teacher attendance signatures; existing school, teacher, class and timetable data is untouched.
CREATE TABLE IF NOT EXISTS public.sm_teacher_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id text NOT NULL REFERENCES public.sm_schools(id) ON DELETE CASCADE,
  teacher_id text NOT NULL REFERENCES public.sm_teachers(id) ON DELETE CASCADE,
  attendance_date date NOT NULL,
  signed_at timestamptz NOT NULL DEFAULT now(),
  signature_data text NOT NULL,
  signed_by_account uuid REFERENCES public.sm_accounts(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sm_teacher_attendance_signature_size CHECK (octet_length(signature_data) <= 700000),
  CONSTRAINT sm_teacher_attendance_once_per_day UNIQUE (school_id, teacher_id, attendance_date)
);
CREATE INDEX IF NOT EXISTS sm_teacher_attendance_school_date_idx
  ON public.sm_teacher_attendance (school_id, attendance_date, signed_at);
ALTER TABLE public.sm_teacher_attendance ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.sm_teacher_attendance IS 'Manager-recorded daily teacher attendance signatures, isolated by school.';
