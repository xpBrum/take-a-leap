import http from "node:http";
import { createRemoteJWKSet, jwtVerify } from "jose";
import pg from "pg";

const { Pool } = pg;
const required = ["DATABASE_URL", "NEON_AUTH_JWKS_URL", "NEON_AUTH_ISSUER", "APP_ORIGIN"];
for (const name of required) {
  if (!process.env[name]) {
    console.error(`Missing required environment variable: ${name}`);
    process.exit(1);
  }
}

const port = Number(process.env.PORT || 8788);
const appOrigin = new URL(process.env.APP_ORIGIN).origin;
const jwks = createRemoteJWKSet(new URL(process.env.NEON_AUTH_JWKS_URL));
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: true },
  max: 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

function send(res, status, payload, originAllowed) {
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (originAllowed) {
    headers["Access-Control-Allow-Origin"] = appOrigin;
    headers["Vary"] = "Origin";
    headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
    headers["Access-Control-Allow-Methods"] = "GET, OPTIONS";
  }
  res.writeHead(status, headers);
  res.end(payload === null ? "" : JSON.stringify(payload));
}

async function authenticate(req) {
  const value = String(req.headers.authorization || "");
  if (!value.startsWith("Bearer ")) return null;
  const token = value.slice(7).trim();
  if (!token || token.length > 16_384) return null;
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: process.env.NEON_AUTH_ISSUER,
      algorithms: ["EdDSA"],
    });
    if (typeof payload.sub !== "string" || !payload.sub) return null;
    return { userId: payload.sub };
  } catch {
    return null;
  }
}

async function loadProfile(userId, createIfMissing = false) {
  if (createIfMissing) {
    await pool.query(
      "INSERT INTO app.profiles (user_id, role) VALUES ($1, 'student') ON CONFLICT (user_id) DO NOTHING",
      [userId],
    );
  }
  const result = await pool.query(
    "SELECT user_id, role, display_name, student_id, created_at FROM app.profiles WHERE user_id = $1",
    [userId],
  );
  return result.rows[0] || null;
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  const originAllowed = !origin || origin === appOrigin;
  if (!originAllowed) return send(res, 403, { error: "Origin not allowed" }, false);
  if (req.method === "OPTIONS") return send(res, 204, null, true);

  const url = new URL(req.url || "/", "http://localhost");
  if (req.method === "GET" && url.pathname === "/health") {
    return send(res, 200, { status: "ok" }, true);
  }
  if (req.method !== "GET" || !url.pathname.startsWith("/api/")) {
    return send(res, 404, { error: "Not found" }, true);
  }

  const identity = await authenticate(req);
  if (!identity) return send(res, 401, { error: "Unauthorized" }, true);

  try {
    if (url.pathname === "/api/me") {
      const profile = await loadProfile(identity.userId, true);
      return send(res, 200, { profile }, true);
    }

    const profile = await loadProfile(identity.userId);
    if (!profile) return send(res, 403, { error: "Application profile not provisioned" }, true);

    const isStaff = ["admin", "teacher"].includes(profile.role);

    if (url.pathname === "/api/lessons") {
      const result = isStaff
        ? await pool.query(
            "SELECT id, title, level, content_type, description, content, status, created_at, updated_at FROM app.lessons ORDER BY updated_at DESC LIMIT 200",
          )
        : profile.role === "student" && profile.student_id
          ? await pool.query(
              "SELECT l.id, l.title, l.level, l.content_type, l.description, l.content, l.status, l.created_at, l.updated_at FROM app.lessons l JOIN app.student_lesson_assignments a ON a.lesson_id = l.id WHERE a.student_id = $1 AND a.status <> 'cancelled' AND l.status = 'published' ORDER BY a.assigned_at DESC LIMIT 200",
              [profile.student_id],
            )
          : null;
      if (!result) return send(res, 403, { error: "Student profile is not linked" }, true);
      return send(res, 200, { lessons: result.rows }, true);
    }

    if (url.pathname === "/api/activities") {
      const result = isStaff
        ? await pool.query(
            "SELECT id, title, level, activity_type, description, content, status, created_at, updated_at FROM app.activities ORDER BY updated_at DESC LIMIT 200",
          )
        : profile.role === "student" && profile.student_id
          ? await pool.query(
              "SELECT a.id, a.title, a.level, a.activity_type, a.description, a.content, a.status, a.created_at, a.updated_at FROM app.activities a JOIN app.student_activity_assignments sa ON sa.activity_id = a.id WHERE sa.student_id = $1 AND sa.status <> 'cancelled' AND a.status = 'published' ORDER BY sa.assigned_at DESC LIMIT 200",
              [profile.student_id],
            )
          : null;
      if (!result) return send(res, 403, { error: "Student profile is not linked" }, true);
      return send(res, 200, { activities: result.rows }, true);
    }

    if (url.pathname === "/api/lesson-assignments" || url.pathname === "/api/activity-assignments") {
      const isLesson = url.pathname === "/api/lesson-assignments";
      const requestedStudent = url.searchParams.get("studentId");
      let targetStudent = profile.student_id;
      if (isStaff && requestedStudent) {
        if (!/^[0-9a-f-]{36}$/i.test(requestedStudent)) {
          return send(res, 400, { error: "Invalid studentId" }, true);
        }
        targetStudent = requestedStudent;
      } else if (isStaff && !requestedStudent) {
        const result = await pool.query(
          isLesson
            ? "SELECT id, student_id, lesson_id, assigned_by, status, assigned_at, completed_at FROM app.student_lesson_assignments ORDER BY assigned_at DESC LIMIT 500"
            : "SELECT id, student_id, activity_id, assigned_by, status, due_at, assigned_at FROM app.student_activity_assignments ORDER BY assigned_at DESC LIMIT 500",
        );
        return send(res, 200, isLesson ? { assignments: result.rows } : { assignments: result.rows }, true);
      }
      if (!targetStudent) return send(res, 403, { error: "Student profile is not linked" }, true);
      const result = await pool.query(
        isLesson
          ? "SELECT id, student_id, lesson_id, assigned_by, status, assigned_at, completed_at FROM app.student_lesson_assignments WHERE student_id = $1 ORDER BY assigned_at DESC LIMIT 200"
          : "SELECT id, student_id, activity_id, assigned_by, status, due_at, assigned_at FROM app.student_activity_assignments WHERE student_id = $1 ORDER BY assigned_at DESC LIMIT 200",
        [targetStudent],
      );
      return send(res, 200, { assignments: result.rows }, true);
    }

    if (url.pathname === "/api/students") {
      if (!["admin", "teacher"].includes(profile.role)) {
        return send(res, 403, { error: "Forbidden" }, true);
      }
      const result = await pool.query(
        "SELECT id, name, email, status, created_at FROM app.students ORDER BY name LIMIT 200",
      );
      return send(res, 200, { students: result.rows }, true);
    }

    const match = url.pathname.match(/^\/api\/students\/([0-9a-f-]{36})$/i);
    if (match) {
      const studentId = match[1];
      const isStaff = ["admin", "teacher"].includes(profile.role);
      if (!isStaff && (profile.role !== "student" || profile.student_id !== studentId)) {
        return send(res, 403, { error: "Forbidden" }, true);
      }
      const result = await pool.query(
        "SELECT id, name, email, status, created_at FROM app.students WHERE id = $1",
        [studentId],
      );
      if (!result.rowCount) return send(res, 404, { error: "Student not found" }, true);
      return send(res, 200, { student: result.rows[0] }, true);
    }

    return send(res, 404, { error: "Not found" }, true);
  } catch (error) {
    console.error("Request failed:", error?.message || "unknown error");
    return send(res, 500, { error: "Internal server error" }, true);
  }
});

server.listen(port, () => console.log(`Take a Leap API listening on port ${port}`));

async function shutdown() {
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
