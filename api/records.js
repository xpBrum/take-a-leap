import { withUserContext } from "./_lib/context.js";
import { readJson } from "./_lib/http.js";

const TYPES = new Set([
  "student", "lesson", "material", "activity", "activity_attempt",
  "booking", "financial_entry", "document", "announcement", "setting"
]);
const STUDENT_WRITABLE = new Set(["activity_attempt", "booking"]);

export default async function handler(req, res) {
  return withUserContext(req, res, async ({ client, profile }) => {
    const isAdmin = profile.role === "admin";

    if (req.method === "GET") {
      const type = typeof req.query?.type === "string" ? req.query.type : null;
      if (type && !TYPES.has(type)) return res.status(400).json({ error: "Invalid record type" });
      const limit = Math.min(Math.max(Number.parseInt(req.query?.limit || "50", 10) || 50, 1), 100);
      const offset = Math.max(Number.parseInt(req.query?.offset || "0", 10) || 0, 0);
      const values = [profile.tenant_id];
      let where = "tenant_id = $1 AND deleted_at IS NULL";
      if (type) { values.push(type); where += ` AND record_type = $${values.length}`; }
      values.push(limit, offset);
      const rows = await client.query(
        `SELECT id, record_type, data, created_at, updated_at
         FROM app.records WHERE ${where}
         ORDER BY created_at DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
        values
      );
      return res.status(200).json({ records: rows.rows, limit, offset });
    }

    if (req.method === "POST") {
      const body = await readJson(req);
      if (!TYPES.has(body.record_type) || !body.data || typeof body.data !== "object" || Array.isArray(body.data)) {
        return res.status(400).json({ error: "Invalid record payload" });
      }
      if (!isAdmin && !STUDENT_WRITABLE.has(body.record_type)) {
        return res.status(403).json({ error: "Insufficient permission" });
      }
      const ownerId = isAdmin ? (body.owner_user_id || null) : profile.user_id;
      const inserted = await client.query(
        `INSERT INTO app.records (tenant_id, owner_user_id, record_type, data, created_by)
         VALUES ($1,$2,$3,$4::jsonb,$5)
         RETURNING id, record_type, data, created_at, updated_at`,
        [profile.tenant_id, ownerId, body.record_type, JSON.stringify(body.data), profile.user_id]
      );
      const record = inserted.rows[0];
      await client.query(
        "INSERT INTO app.audit_events (tenant_id, actor_user_id, action, resource_type, resource_id) VALUES ($1,$2,'create',$3,$4)",
        [profile.tenant_id, profile.user_id, record.record_type, record.id]
      );
      return res.status(201).json({ record });
    }

    if (req.method === "PATCH") {
      const body = await readJson(req);
      if (!body.id || !body.data || typeof body.data !== "object" || Array.isArray(body.data)) {
        return res.status(400).json({ error: "Record id and object data are required" });
      }
      const existing = await client.query(
        "SELECT id, record_type FROM app.records WHERE id = $1 AND tenant_id = $2 AND deleted_at IS NULL",
        [body.id, profile.tenant_id]
      );
      if (!existing.rowCount) return res.status(404).json({ error: "Record not found" });
      if (!isAdmin && !STUDENT_WRITABLE.has(existing.rows[0].record_type)) {
        return res.status(403).json({ error: "Insufficient permission" });
      }
      const updated = await client.query(
        `UPDATE app.records SET data = $1::jsonb, updated_at = now()
         WHERE id = $2 AND tenant_id = $3 AND deleted_at IS NULL
         RETURNING id, record_type, data, created_at, updated_at`,
        [JSON.stringify(body.data), body.id, profile.tenant_id]
      );
      await client.query(
        "INSERT INTO app.audit_events (tenant_id, actor_user_id, action, resource_type, resource_id) VALUES ($1,$2,'update',$3,$4)",
        [profile.tenant_id, profile.user_id, existing.rows[0].record_type, body.id]
      );
      return res.status(200).json({ record: updated.rows[0] });
    }

    if (req.method === "DELETE") {
      if (!isAdmin) return res.status(403).json({ error: "Administrator permission required" });
      const id = req.query?.id;
      if (typeof id !== "string") return res.status(400).json({ error: "Record id is required" });
      const deleted = await client.query(
        `UPDATE app.records SET deleted_at = now(), updated_at = now()
         WHERE id = $1 AND tenant_id = $2 AND deleted_at IS NULL
         RETURNING id, record_type`,
        [id, profile.tenant_id]
      );
      if (!deleted.rowCount) return res.status(404).json({ error: "Record not found" });
      await client.query(
        "INSERT INTO app.audit_events (tenant_id, actor_user_id, action, resource_type, resource_id) VALUES ($1,$2,'soft_delete',$3,$4)",
        [profile.tenant_id, profile.user_id, deleted.rows[0].record_type, id]
      );
      return res.status(200).json({ deleted: true });
    }
    res.setHeader("Allow", "GET,POST,PATCH,DELETE,OPTIONS");
    return res.status(405).json({ error: "Method not allowed" });
  });
}
