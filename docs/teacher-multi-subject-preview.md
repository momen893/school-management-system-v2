# Multi-subject teacher preview

This branch is a non-production preview of the multi-subject teacher model.

- A teacher is stored once and can have multiple subject assignments.
- Each subject assignment owns its own grade/class-section list.
- Timetable entries keep their own subject, teacher, class, day, and period.
- Teacher portal access and notifications remain linked to the single teacher ID.
- Backups/restores include subject assignments.
- Existing timetable rows are backfilled into the assignment table without rewriting existing teachers or timetable rows.

The Vercel preview environment for this branch is scoped to the isolated Supabase staging project. Do not merge this branch into production without reviewing the preview first.
