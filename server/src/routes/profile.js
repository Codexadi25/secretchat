import { Router } from "express";
import { randomBytes } from "node:crypto";
import User from "../models/User.js";

const router = Router();

function normalizeUsername(raw) {
  return String(raw || "").trim().replace(/^@+/, "").toLowerCase();
}

router.get("/me", async (req, res, next) => {
  try {
    let user = await User.findOne({ uid: req.user.uid }).select("uid username displayName photoURL createdAt");
    if (!user) {
      const defaultUsername = `user_${randomBytes(3).toString("hex")}`;
      user = await User.create({ uid: req.user.uid, username: defaultUsername, displayName: "Doraemon" });
    } else if (!user.username) {
      user.username = `user_${randomBytes(3).toString("hex")}`;
      await user.save();
    }
    res.json({
      uid: user.uid,
      username: user.username,
      displayName: user.displayName,
      photoURL: user.photoURL,
      createdAt: user.createdAt
    });
  } catch (e) { next(e); }
});

router.put("/me", async (req, res, next) => {
  try {
    const displayName = String(req.body.displayName || "").trim().slice(0, 32);
    const photoURL = String(req.body.photoURL || "").trim().slice(0, 1000);
    const username = normalizeUsername(req.body.username);
    if (!displayName) return res.status(400).json({ error: "Display name is required" });

    const existing = await User.findOne({ uid: req.user.uid });
    const update = { displayName, photoURL };

    if (username && username !== existing?.username) {
      if (!/^[a-z0-9._]{3,30}$/.test(username)) {
        return res.status(400).json({ error: "Username must be 3-30 characters (letters, numbers, . or _)." });
      }
      const taken = await User.findOne({ username, uid: { $ne: req.user.uid } });
      if (taken) return res.status(409).json({ error: "That username is already taken." });

      const fourteenDaysAgo = Date.now() - 14 * 24 * 60 * 60 * 1000;
      const recentChanges = (existing?.usernameChangedAt || []).filter(d => new Date(d).getTime() > fourteenDaysAgo);
      if (recentChanges.length >= 2) {
        return res.status(429).json({ error: "You can only change your username twice every 14 days." });
      }
      update.username = username;
      update.usernameChangedAt = [...recentChanges, new Date()];
    }

    const user = await User.findOneAndUpdate(
      { uid: req.user.uid },
      { $set: update },
      { new: true, upsert: true }
    ).select("uid username displayName photoURL createdAt");
    res.json(user);
  } catch (e) { next(e); }
});

router.get("/search", async (req, res, next) => {
  try {
    const q = String(req.query.q || "").trim().replace(/^@+/, "");
    if (!q) return res.json([]);
    const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const users = await User.find({
      uid: { $ne: req.user.uid },
      $or: [{ username: regex }, { displayName: regex }]
    })
      .select("uid username displayName photoURL")
      .limit(10)
      .lean();
    res.json(users);
  } catch (e) { next(e); }
});

export default router;
