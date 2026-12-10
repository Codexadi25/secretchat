import { Router } from "express";
import { randomBytes } from "node:crypto";
import User from "../models/User.js";
import Follow from "../models/Follow.js";
import { rtdbAdmin } from "../config/firebaseAdmin.js";
import { searchUsers } from "../algorithms/vectorSearch.js";
import { buildConnectionGraph, suggestConnections } from "../algorithms/connectionGraph.js";

const router = Router();

function normalizeUsername(raw) {
  return String(raw || "").trim().replace(/^@+/, "").toLowerCase();
}

router.get("/me", async (req, res, next) => {
  try {
    let user = await User.findOne({ uid: req.user.uid }).select("uid username displayName photoURL bio followers following createdAt");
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
      bio: user.bio || "",
      followers: user.followers || [],
      following: user.following || [],
      createdAt: user.createdAt
    });
  } catch (e) { next(e); }
});

router.put("/me", async (req, res, next) => {
  try {
    const displayName = String(req.body.displayName || "").trim().slice(0, 32);
    const photoURL = String(req.body.photoURL || "").trim().slice(0, 500_000);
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

router.get("/check-username", async (req, res, next) => {
  try {
    const raw = String(req.query.username || "").trim().toLowerCase().replace(/^@+/, "");
    if (!/^[a-z0-9._]{3,30}$/.test(raw)) {
      return res.json({ available: false, error: "Username must be 3-30 characters (letters, numbers, . or _)." });
    }
    const taken = await User.exists({ username: raw, uid: { $ne: req.user.uid } });
    res.json({ available: !taken, username: raw });
  } catch (e) { next(e); }
});

router.get("/suggestions", async (req, res, next) => {
  try {
    const users = await User.find({}).select("uid username displayName photoURL following").lean();
    const graph = buildConnectionGraph(users);
    const suggestions = suggestConnections(graph, users, req.user.uid, 6);
    res.json(suggestions);
  } catch (e) { next(e); }
});

router.get("/search", async (req, res, next) => {
  try {
    const users = await searchUsers(User, req.query.q, req.user.uid, 10);
    res.json(users);
  } catch (e) { next(e); }
});

router.get("/:uid", async (req, res, next) => {
  try {
    const uid = String(req.params.uid || "").trim();
    const [user, me] = await Promise.all([
      User.findOne({ uid }).select("uid username displayName photoURL bio interests followers following createdAt").lean(),
      User.findOne({ uid: req.user.uid }).select("following").lean()
    ]);
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json({
      ...user,
      followers: user.followers || [],
      following: user.following || [],
      _following: (me?.following || []).includes(uid),
      isOwnProfile: uid === req.user.uid
    });
  } catch (e) { next(e); }
});

router.put("/:uid", (req, res) => {
  if (req.params.uid !== req.user.uid) {
    return res.status(403).json({ error: "Forbidden: you can only manage your own profile." });
  }
  return res.status(400).json({ error: "Use PUT /api/profile/me to update your profile." });
});

router.delete("/:uid", (req, res) => {
  if (req.params.uid !== req.user.uid) {
    return res.status(403).json({ error: "Forbidden: you cannot modify another user's account." });
  }
  return res.status(403).json({ error: "Account deletion is not enabled." });
});

router.get("/:uid/followers", async (req, res, next) => {
  try {
    const user = await User.findOne({ uid: req.params.uid }).select("_id").lean();
    if (!user) return res.status(404).json({ error: "User not found." });
    const rows = await Follow.find({ following: user._id, status: "accepted" })
      .populate("follower", "uid username displayName photoURL")
      .lean();
    res.json(rows.map((r) => r.follower).filter(Boolean));
  } catch (e) { next(e); }
});

router.get("/:uid/following", async (req, res, next) => {
  try {
    const user = await User.findOne({ uid: req.params.uid }).select("_id").lean();
    if (!user) return res.status(404).json({ error: "User not found." });
    const rows = await Follow.find({ follower: user._id, status: "accepted" })
      .populate("following", "uid username displayName photoURL")
      .lean();
    res.json(rows.map((r) => r.following).filter(Boolean));
  } catch (e) { next(e); }
});

router.post("/:uid/follow", async (req, res, next) => {
  try {
    const targetUid = String(req.params.uid || "").trim();
    if (!targetUid || targetUid === req.user.uid) {
      return res.status(400).json({ error: "Invalid target user." });
    }
    const [me, target] = await Promise.all([
      User.findOne({ uid: req.user.uid }),
      User.findOne({ uid: targetUid })
    ]);
    if (!me || !target) return res.status(404).json({ error: "User not found." });

    const existing = await Follow.findOne({ follower: me._id, following: target._id });
    if (existing) {
      await Follow.deleteOne({ _id: existing._id });
      me.following = (me.following || []).filter(id => id !== targetUid);
      target.followers = (target.followers || []).filter(id => id !== req.user.uid);
    } else {
      await Follow.create({ follower: me._id, following: target._id, status: "accepted" });
      me.following = [...new Set([...(me.following || []), targetUid])];
      target.followers = [...new Set([...(target.followers || []), req.user.uid])];
    }
    await Promise.all([me.save(), target.save()]);
    res.json({ following: !existing, followersCount: target.followers.length });
  } catch (e) { next(e); }
});

router.post("/:uid/view", async (req, res, next) => {
  try {
    const targetUid = String(req.params.uid || "").trim();
    if (!targetUid || targetUid === req.user.uid) return res.json({ ok: true });
    const viewer = await User.findOne({ uid: req.user.uid }).select("uid username displayName").lean();
    if (!viewer) return res.json({ ok: true });
    const now = new Date();
    const hhmm = now.toTimeString().slice(0, 5);
    const lat = req.body?.lat ?? null;
    const lng = req.body?.lng ?? null;
    await rtdbAdmin.ref(`notifications/${targetUid}`).push({
      type: "profile_view",
      viewerUid: viewer.uid,
      viewerUsername: viewer.username || "user",
      viewerDisplayName: viewer.displayName || viewer.username || "User",
      time: hhmm,
      lat,
      lng,
      createdAt: now.toISOString(),
    });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

export default router;
