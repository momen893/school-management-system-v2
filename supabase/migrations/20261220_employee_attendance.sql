-- Additive employee attendance support. Existing teacher records and signatures are untouched.
CREATE TABLE IF NOT EXISTS public.sm_employees (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES public.sm_schools(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sm_employees_school_created_idx ON public.sm_employees (school_id, created_at);
CREATE TABLE IF NOT EXISTS public.sm_employee_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id text NOT NULL REFERENCES public.sm_schools(id) ON DELETE CASCADE,
  employee_id text NOT NULL REFERENCES public.sm_employees(id) ON DELETE CASCADE,
  attendance_date date NOT NULL,
  signed_at timestamptz NOT NULL DEFAULT now(),
  signature_data text NOT NULL,
  signed_by_account uuid REFERENCES public.sm_accounts(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sm_employee_attendance_signature_size CHECK (octet_length(signature_data) <= 700000),
  CONSTRAINT sm_employee_attendance_once_per_day UNIQUE (school_id, employee_id, attendance_date)
);
CREATE INDEX IF NOT EXISTS sm_employee_attendance_school_date_idx ON public.sm_employee_attendance (school_id, attendance_date, signed_at);
ALTER TABLE public.sm_employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sm_employee_attendance ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.sm_employees IS 'School employees who are not teachers and do not participate in timetables.';
COMMENT ON TABLE public.sm_employee_attendance IS 'Manager-recorded daily employee attendance signatures, isolated by school.';
