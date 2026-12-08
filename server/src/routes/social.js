import { Router } from "express";
import Post from "../models/Post.js";
import Story from "../models/Story.js";
import User from "../models/User.js";

const router = Router();

router.get("/posts", async (req, res, next) => {
  try {
    const uid = String(req.query.uid || req.user.uid);
    const posts = await Post.find({ uid }).sort({ createdAt: -1 }).limit(30).lean();
    res.json(posts);
  } catch (e) { next(e); }
});

router.post("/posts", async (req, res, next) => {
  try {
    const imageUrl = String(req.body.imageUrl || "").trim();
    const caption = String(req.body.caption || "").trim().slice(0, 300);
    if (!imageUrl) return res.status(400).json({ error: "Image is required" });
    const post = await Post.create({ uid: req.user.uid, imageUrl, caption });
    res.status(201).json(post);
  } catch (e) { next(e); }
});

router.get("/music", async (req, res, next) => {
  try {
    const q = String(req.query.q || "top hits").trim();
    const resp = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=10`);
    const data = await resp.json();
    const tracks = (data.results || [])
      .filter(t => t.previewUrl)
      .map(t => ({
        id: String(t.trackId),
        title: t.trackName,
        artist: t.artistName,
        cover: t.artworkUrl100,
        previewUrl: t.previewUrl
      }));
    res.json(tracks);
  } catch (e) { next(e); }
});

router.get("/stories", async (_req, res, next) => {
  try {
    const stories = await Story.find({ expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }).limit(30).lean();
    const uids = [...new Set(stories.map(s => s.uid))];
    const users = await User.find({ uid: { $in: uids } }).select("uid username displayName photoURL").lean();
    const userMap = Object.fromEntries(users.map(u => [u.uid, u]));
    res.json(
      stories.map(s => ({
        ...s,
        author: userMap[s.uid] || { uid: s.uid, displayName: "User", username: "user" }
      }))
    );
  } catch (e) { next(e); }
});

router.post("/stories", async (req, res, next) => {
  try {
    const mediaUrl = String(req.body.mediaUrl || "").trim();
    const mediaType = req.body.mediaType === "video" ? "video" : "image";
    const caption = String(req.body.caption || "").trim().slice(0, 200);
    const musicTitle = String(req.body.musicTitle || "").trim().slice(0, 120);
    const musicArtist = String(req.body.musicArtist || "").trim().slice(0, 120);
    const musicPreviewUrl = String(req.body.musicPreviewUrl || "").trim().slice(0, 500);
    const musicStartSec = Math.max(0, Number(req.body.musicStartSec || 0));
    const musicDurationSec = Math.min(60, Math.max(5, Number(req.body.musicDurationSec || 15)));
    if (!mediaUrl) return res.status(400).json({ error: "Story media is required" });
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const story = await Story.create({
      uid: req.user.uid,
      mediaUrl,
      mediaType,
      caption,
      musicTitle,
      musicArtist,
      musicPreviewUrl,
      musicStartSec,
      musicDurationSec,
      expiresAt
    });
    res.status(201).json(story);
  } catch (e) { next(e); }
});

router.post("/stories/:id/view", async (req, res, next) => {
  try {
    const story = await Story.findById(req.params.id);
    if (!story) return res.status(404).json({ error: "Story not found" });
    const already = story.views.some(v => v.uid === req.user.uid);
    if (!already) {
      const u = await User.findOne({ uid: req.user.uid }).select("displayName username").lean();
      story.views.push({
        uid: req.user.uid,
        displayName: u?.displayName || "User",
        username: u?.username || "user"
      });
      await story.save();
    }
    res.json({ views: story.views });
  } catch (e) { next(e); }
});

router.post("/stories/:id/react", async (req, res, next) => {
  try {
    const emoji = String(req.body.emoji || "").trim().slice(0, 8);
    if (!emoji) return res.status(400).json({ error: "Emoji is required" });
    const story = await Story.findById(req.params.id);
    if (!story) return res.status(404).json({ error: "Story not found" });
    const u = await User.findOne({ uid: req.user.uid }).select("displayName").lean();
    story.reactions = story.reactions.filter(r => r.uid !== req.user.uid);
    story.reactions.push({ uid: req.user.uid, displayName: u?.displayName || "User", emoji });
    await story.save();
    res.json({ reactions: story.reactions });
  } catch (e) { next(e); }
});

export default router;
