import "dotenv/config";
import express from "express";
import { Readable } from "node:stream";
import dns from "node:dns";
dns.setServers(["8.8.8.8", "1.1.1.1"]);
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import { requireAuth } from "./middleware/auth.js";
import profileRoutes from "./routes/profile.js";
import roomRoutes from "./routes/rooms.js";
import messageRoutes from "./routes/messages.js";
import socialRoutes from "./routes/social.js";

const app = express();
app.use(helmet());
const allowedOrigins = new Set(process.env.CLIENT_ORIGIN);
const corsOptions = {
  origin: (origin, cb) => cb(null, !origin || allowedOrigins.has(origin)),
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
};
app.use(cors(corsOptions));
app.options("*", cors(corsOptions));
app.use((req, res, next) => {
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});
app.use(express.json({ limit: "5mb" }));
app.use(rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false }));
app.get("/api/health", (_req, res) => res.json({ ok: true, service: "secretchat-api" }));
app.get("/api/download/apk", async (_req, res, next) => {
  try {
    let apkUrl = process.env.APK_DOWNLOAD_URL || "";
    if (!apkUrl) {
      const relRes = await fetch("https://api.github.com/repos/Codexadi25/secretchat/releases/latest");
      if (relRes.ok) {
        const rel = await relRes.json();
        apkUrl = rel?.assets?.find(a => /\.apk$/i.test(a.name || ""))?.browser_download_url || "";
      }
    }
    if (!apkUrl) return res.status(404).json({ error: "APK release not found" });
    const upstream = await fetch(apkUrl);
    if (!upstream.ok || !upstream.body) return res.status(502).json({ error: "Failed to fetch APK" });
    res.setHeader("Content-Disposition", 'attachment; filename="TickChat.apk"');
    res.setHeader("Content-Type", "application/vnd.android.package-archive");
    const len = upstream.headers.get("content-length");
    if (len) res.setHeader("Content-Length", len);
    Readable.fromWeb(upstream.body).pipe(res);
  } catch (e) { next(e); }
});
app.use("/api", requireAuth);
app.use("/api/profile", profileRoutes);
app.use("/api/rooms", roomRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/social", socialRoutes);

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

const port = process.env.PORT || 4000;
await mongoose.connect(process.env.MONGODB_URI);
if (!process.env.VERCEL) {
  app.listen(port, () => console.log(`SecretChat API listening on http://localhost:${port}`));
}
export default app;
