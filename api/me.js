import { withUserContext } from "./_lib/context.js";

export default async function handler(req, res) {
  return withUserContext(req, res, async ({ profile, claims }) => {
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET,OPTIONS");
      return res.status(405).json({ error: "Method not allowed" });
    }
    return res.status(200).json({
      user: {
        id: profile.user_id,
        email: claims.email,
        name: profile.display_name || claims.name || "",
        role: profile.role,
        status: profile.status
      }
    });
  });
}
