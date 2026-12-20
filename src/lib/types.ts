export interface ClassRow {
  id: string;
  grade: string;
  section: string;
  name: string;
  grade_order: number;
  created_at?: string;
}

export interface TeacherAssignment {
  subject: string;
  classes: string[];
}

export interface Teacher {
  id: string;
  name: string;
  subject: string;
  phone: string | null;
  classes: string[];
  assignments?: TeacherAssignment[];
  created_at?: string;
}

export interface Subject {
  id?: number;
  key: string;
  grades: string[];
  label: string;
  color: string;
  sort_order: number;
}

export interface Entry {
  id: number;
  class_id: string;
  teacher_id: string;
  day: string;
  period: number;
  subject: string | null;
  updated_at?: string;
}

export interface Activity {
  id: number;
  text: string;
  type: string;
  created_at: string;
}

export interface Conflict {
  teacher_id: string;
  teacher_name: string;
  day: string;
  day_order: number;
  period: number;
  first_entry_id: number | null;
  second_entry_id: number | null;
  first_class_id: string;
  first_class_name: string;
  second_class_id: string;
  second_class_name: string;
  reason: string;
  message: string;
}

export type Perm = 'manage_teachers' | 'manage_classes' | 'manage_subjects' | 'manage_schedule' | 'view_all' | 'export' | 'backup' | 'manage_settings';

export interface Me {
  id: string;
  username: string;
  full_name: string;
  role: 'principal' | 'deputy' | 'teacher';
  teacher_id: string | null;
  perms: Record<Perm, boolean>;
  all_perms: Perm[];
  admin_code_default?: boolean;
  school: { id: string; name: string };
}

export interface Account {
  id: string;
  username: string;
  full_name: string;
  role: 'principal' | 'deputy' | 'teacher';
  teacher_id: string | null;
  active: boolean;
  permissions: Record<Perm, boolean>;
  created_at?: string;
}

export interface AppData {
  me: Me | null;
  accounts_count: number;
  classes: ClassRow[];
  teachers: Teacher[];
  subjects: Subject[];
  entries: Entry[];
  settings: Record<string, string>;
  activities: Activity[];
}
