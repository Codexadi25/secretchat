import { firebaseAdmin } from "../config/firebaseAdmin.js";

export async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) return res.status(401).json({ error: "Authentication required" });
    req.user = await firebaseAdmin.auth().verifyIdToken(token);
    next();
  } catch (err) {
    console.error("Auth token verification failed:", err.code || err.message);
    return res.status(401).json({
      error: `Invalid or expired authentication token (${err.code || err.message})`
    });
  }
}
