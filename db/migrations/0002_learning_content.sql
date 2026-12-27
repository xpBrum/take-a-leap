-- Take a Leap: normalized learning content and student assignments.
-- Apply only to Neon development while the API and UI are migrated module by module.

CREATE TABLE IF NOT EXISTS app.lessons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  level text,
  content_type text NOT NULL DEFAULT 'lesson',
  description text,
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  created_by text REFERENCES app.profiles(user_id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.lesson_slides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id uuid NOT NULL REFERENCES app.lessons(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 0),
  title text,
  body text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lesson_id, position)
);

CREATE TABLE IF NOT EXISTS app.activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  level text,
  activity_type text NOT NULL DEFAULT 'practice',
  description text,
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  created_by text REFERENCES app.profiles(user_id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.student_lesson_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES app.students(id) ON DELETE CASCADE,
  lesson_id uuid NOT NULL REFERENCES app.lessons(id) ON DELETE CASCADE,
  assigned_by text REFERENCES app.profiles(user_id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned','in_progress','completed','cancelled')),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (student_id, lesson_id)
);

CREATE TABLE IF NOT EXISTS app.student_activity_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES app.students(id) ON DELETE CASCADE,
  activity_id uuid NOT NULL REFERENCES app.activities(id) ON DELETE CASCADE,
  assigned_by text REFERENCES app.profiles(user_id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned','in_progress','submitted','reviewed','cancelled')),
  due_at timestamptz,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, activity_id)
);

CREATE TABLE IF NOT EXISTS app.activity_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES app.student_activity_assignments(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES app.students(id) ON DELETE CASCADE,
  response jsonb NOT NULL DEFAULT '{}'::jsonb,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  attempt_number integer NOT NULL DEFAULT 1 CHECK (attempt_number > 0),
  UNIQUE (assignment_id, attempt_number)
);

CREATE TABLE IF NOT EXISTS app.lesson_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES app.students(id) ON DELETE CASCADE,
  lesson_id uuid REFERENCES app.lessons(id) ON DELETE SET NULL,
  teacher_user_id text REFERENCES app.profiles(user_id) ON DELETE SET NULL,
  student_visible_feedback text NOT NULL DEFAULT '',
  teacher_private_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS lesson_status_idx ON app.lessons(status);

CREATE INDEX IF NOT EXISTS activity_status_idx ON app.activities(status);

CREATE INDEX IF NOT EXISTS lesson_assignments_student_idx ON app.student_lesson_assignments(student_id,status);

CREATE INDEX IF NOT EXISTS activity_assignments_student_idx ON app.student_activity_assignments(student_id,status);

CREATE INDEX IF NOT EXISTS activity_submissions_student_idx ON app.activity_submissions(student_id,submitted_at DESC);

COMMENT ON TABLE app.lesson_feedback IS 'Student-visible feedback and teacher-private notes are separate columns; API must never expose teacher_private_note to students.';
