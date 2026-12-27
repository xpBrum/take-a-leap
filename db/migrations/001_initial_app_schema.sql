-- Take a Leap: privacy-first application schema
-- Apply first to the Neon staging branch; promote through reviewed migrations only.
CREATE SCHEMA IF NOT EXISTS app;

CREATE TABLE IF NOT EXISTS app.tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.profiles (
  user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES app.tenants(id) ON DELETE RESTRICT,
  role text NOT NULL DEFAULT 'student' CHECK (role IN ('admin','student')),
  display_name text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS profiles_tenant_role_idx ON app.profiles(tenant_id, role, status);

-- Flexible typed records allow gradual migration of the existing platform without
-- copying demo/localStorage data blindly. Files themselves belong in private object storage.
CREATE TABLE IF NOT EXISTS app.records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  owner_user_id uuid REFERENCES app.profiles(user_id) ON DELETE RESTRICT,
  record_type text NOT NULL CHECK (record_type IN (
    'student','lesson','material','activity','activity_attempt',
    'booking','financial_entry','document','announcement','setting'
  )),
  data jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(data) = 'object'),
  created_by uuid NOT NULL REFERENCES app.profiles(user_id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS records_tenant_type_created_idx ON app.records(tenant_id, record_type, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS records_owner_type_idx ON app.records(owner_user_id, record_type) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS app.audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  actor_user_id uuid NOT NULL REFERENCES app.profiles(user_id) ON DELETE RESTRICT,
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_tenant_created_idx ON app.audit_events(tenant_id, created_at DESC);

ALTER TABLE app.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.tenants FORCE ROW LEVEL SECURITY;
ALTER TABLE app.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE app.records ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.records FORCE ROW LEVEL SECURITY;
ALTER TABLE app.audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.audit_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_read_same_tenant ON app.tenants;
CREATE POLICY tenant_read_same_tenant ON app.tenants FOR SELECT
  USING (id = nullif(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY IF EXISTS profile_read_self_or_admin ON app.profiles;
CREATE POLICY profile_read_self_or_admin ON app.profiles FOR SELECT
  USING (
    user_id = nullif(current_setting('app.user_id', true), '')::uuid
    OR (
      tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
      AND current_setting('app.role', true) = 'admin'
    )
  );

DROP POLICY IF EXISTS records_tenant_isolation ON app.records;
CREATE POLICY records_tenant_isolation ON app.records FOR ALL
  USING (
    tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND (
      owner_user_id = nullif(current_setting('app.user_id', true), '')::uuid
      OR current_setting('app.role', true) = 'admin'
    )
  )
  WITH CHECK (
    tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND (
      owner_user_id = nullif(current_setting('app.user_id', true), '')::uuid
      OR current_setting('app.role', true) = 'admin'
    )
  );

DROP POLICY IF EXISTS audit_read_admin_only ON app.audit_events;
CREATE POLICY audit_read_admin_only ON app.audit_events FOR SELECT
  USING (
    tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND current_setting('app.role', true) = 'admin'
  );
DROP POLICY IF EXISTS audit_insert_self ON app.audit_events;
CREATE POLICY audit_insert_self ON app.audit_events FOR INSERT
  WITH CHECK (
    tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND actor_user_id = nullif(current_setting('app.user_id', true), '')::uuid
  );

COMMENT ON SCHEMA app IS 'Take a Leap application data; access only through the authenticated API.';
COMMENT ON TABLE app.records IS 'Tenant-scoped typed records. Avoid sensitive data unless strictly necessary and legally justified.';
COMMENT ON TABLE app.audit_events IS 'Append-only application audit trail for access and changes.';
