-- Take a Leap: minimal identity and student ownership foundation.
-- Apply only to the Neon development branch during this migration.

CREATE SCHEMA IF NOT EXISTS app;

CREATE TABLE IF NOT EXISTS app.students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.profiles (
  user_id text PRIMARY KEY,
  role text NOT NULL DEFAULT 'student'
    CHECK (role IN ('admin', 'teacher', 'student')),
  display_name text,
  student_id uuid UNIQUE REFERENCES app.students(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profile_student_link_role_check
    CHECK (student_id IS NULL OR role = 'student')
);

CREATE INDEX IF NOT EXISTS profiles_role_idx ON app.profiles(role);
CREATE INDEX IF NOT EXISTS students_status_idx ON app.students(status);

COMMENT ON SCHEMA app IS 'Take a Leap application data; separate from managed neon_auth schema.';
COMMENT ON TABLE app.profiles IS 'Application roles mapped to verified Neon Auth user IDs. Role is never accepted from the browser.';
COMMENT ON TABLE app.students IS 'Student identity records; private notes and learning data will be modeled in separate tables.';
