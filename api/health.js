import { getPool } from "./_lib/db.js";
import { cors, jsonError } from "./_lib/http.js";

export default async function handler(req, res) {
  if (!cors(req, res)) return;
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET,OPTIONS");
    return jsonError(res, 405, "Method not allowed");
  }
  try {
    await getPool().query("SELECT 1");
    return res.status(200).json({ status: "ok" });
  } catch {
    return jsonError(res, 503, "Database unavailable");
  }
}
