import "dotenv/config";
import express from "express";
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
app.use(cors({ origin: process.env.CLIENT_ORIGIN?.split(",") || "http://localhost:5173" }));
app.use(express.json({ limit: "5mb" }));
app.use(rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false }));
app.get("/api/health", (_req, res) => res.json({ ok: true, service: "secretchat-api" }));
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
app.listen(port, () => console.log(`SecretChat API listening on http://localhost:${port}`));
