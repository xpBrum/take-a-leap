import { createRemoteJWKSet, jwtVerify } from "jose";
import { getPool } from "./db.js";
import { cors, jsonError } from "./http.js";

const authBase = process.env.NEON_AUTH_BASE_URL;
if (!authBase) throw new Error("NEON_AUTH_BASE_URL is not configured");
const authOrigin = new URL(authBase).origin;
const jwks = createRemoteJWKSet(new URL(`${authBase.replace(/\/$/, "")}/.well-known/jwks.json`));

export async function withUserContext(req, res, callback) {
  if (!cors(req, res)) return;
  if (!["GET", "POST", "PATCH", "DELETE"].includes(req.method)) {
    res.setHeader("Allow", "GET,POST,PATCH,DELETE,OPTIONS");
    return jsonError(res, 405, "Method not allowed");
  }

  const header = req.headers.authorization || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return jsonError(res, 401, "Authentication required");

  let claims;
  try {
    ({ payload: claims } = await jwtVerify(match[1], jwks, {
      algorithms: ["EdDSA"],
      issuer: authOrigin,
      audience: authOrigin
    }));
  } catch {
    return jsonError(res, 401, "Invalid or expired session");
  }
  if (!claims.sub || claims.emailVerified !== true) {
    return jsonError(res, 401, "Verified account required");
  }

  const client = await getPool().connect();
  let transactionOpen = false;
  try {
    await client.query("BEGIN");
    transactionOpen = true;
    await client.query("SELECT set_config('app.user_id', $1, true)", [claims.sub]);

    const profileResult = await client.query(
      "SELECT user_id, tenant_id, role, display_name, status FROM app.profiles WHERE user_id = $1",
      [claims.sub]
    );
    const profile = profileResult.rows[0];
    if (!profile || profile.status !== "active" || !profile.tenant_id) {
      await client.query("ROLLBACK");
      transactionOpen = false;
      return jsonError(res, 403, "Account pending administrator approval");
    }

    await client.query("SELECT set_config('app.tenant_id', $1, true)", [profile.tenant_id]);
    await client.query("SELECT set_config('app.role', $1, true)", [profile.role]);
    const result = await callback({ client, profile, claims });
    if (transactionOpen) {
      await client.query("COMMIT");
      transactionOpen = false;
    }
    return result;
  } catch (error) {
    if (transactionOpen) await client.query("ROLLBACK").catch(() => {});
    if (error.status) return jsonError(res, error.status, error.message);
    console.error("Take a Leap API error", { name: error.name, code: error.code });
    return jsonError(res, 500, "Internal server error");
  } finally {
    client.release();
  }
}
