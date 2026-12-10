import { Router } from "express";
import mongoose from "mongoose";
import Post from "../models/Post.js";
import cloudinary, { isCloudinaryConfigured } from "../config/cloudinary.js";
import Room from "../models/Room.js";
import Story from "../models/Story.js";
import User from "../models/User.js";
import { recommendPosts } from "../algorithms/postRecommender.js";

const router = Router();

router.get("/explore", async (req, res, next) => {
  try {
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const limit = Math.max(1, Math.min(20, Number(req.query.limit) || 3));
    const [posts, currentUser, users] = await Promise.all([
      Post.find({}).sort({ createdAt: -1 }).limit(120).lean(),
      User.findOne({ uid: req.user.uid }).lean(),
      User.find({}).select("uid username displayName photoURL").lean()
    ]);
    const userMap = new Map(users.map((u) => [u.uid, u]));
    const enriched = posts.map((p) => ({
      ...p,
      authorUid: p.uid,
      author: userMap.get(p.uid) || { uid: p.uid, username: "user", displayName: "User", photoURL: "" }
    }));
    const result = recommendPosts(enriched, currentUser || {}, { offset, limit });
    res.json(result);
  } catch (e) { next(e); }
});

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

router.patch("/posts/:id", async (req, res, next) => {
  try {
    const caption = String(req.body.caption || "").trim().slice(0, 300);
    const update = { caption };
    if (req.body.musicTitle !== undefined) update.musicTitle = String(req.body.musicTitle || "").trim().slice(0, 120);
    if (req.body.musicArtist !== undefined) update.musicArtist = String(req.body.musicArtist || "").trim().slice(0, 120);
    if (req.body.musicPreviewUrl !== undefined) update.musicPreviewUrl = String(req.body.musicPreviewUrl || "").trim().slice(0, 500);
    const updated = await Post.findOneAndUpdate(
      { _id: req.params.id, uid: req.user.uid },
      { $set: update },
      { new: true }
    );
    if (!updated) return res.status(404).json({ error: "Post not found or not owned by you." });
    res.json(updated);
  } catch (e) { next(e); }
});

router.delete("/posts/:id", async (req, res, next) => {
  try {
    const deleted = await Post.findOneAndDelete({ _id: req.params.id, uid: req.user.uid });
    if (!deleted) return res.status(404).json({ error: "Post not found or not owned by you." });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.delete("/stories/:id", async (req, res, next) => {
  try {
    const deleted = await Story.findOneAndDelete({ _id: req.params.id, uid: req.user.uid });
    if (!deleted) return res.status(404).json({ error: "Story not found or not owned by you." });
    storyMetaCache.delete(req.user.uid);
    res.json({ ok: true });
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

const storyMetaCache = new Map();

function getMediaBucket() {
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "storyMedia" });
}

router.get("/media/:id", async (req, res, next) => {
  try {
    const fileId = new mongoose.Types.ObjectId(req.params.id);
    const bucket = getMediaBucket();
    const files = await bucket.find({ _id: fileId }).toArray();
    if (!files.length) return res.status(404).end();
    const file = files[0];
    const total = file.length;
    const contentType = file.contentType || "video/mp4";
    const range = req.headers.range;

    if (range) {
      const [startStr, endStr] = range.replace(/bytes=/, "").split("-");
      const start = parseInt(startStr, 10) || 0;
      const end = endStr ? Math.min(parseInt(endStr, 10), total - 1) : total - 1;
      res.writeHead(206, {
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Accept-Ranges": "bytes",
        "Content-Length": end - start + 1,
        "Content-Type": contentType
      });
      bucket.openDownloadStream(fileId, { start, end: end + 1 }).pipe(res);
    } else {
      res.writeHead(200, {
        "Content-Length": total,
        "Content-Type": contentType,
        "Accept-Ranges": "bytes"
      });
      bucket.openDownloadStream(fileId).pipe(res);
    }
  } catch (e) { next(e); }
});

router.get("/stories/meta", async (req, res, next) => {
  try {
    const cached = storyMetaCache.get(req.user.uid);
    if (cached && Date.now() - cached.ts < 15_000) {
      return res.json(cached.data);
    }
    const [currentUser, rooms] = await Promise.all([
      User.findOne({ uid: req.user.uid }).select("following").lean(),
      Room.find({ members: req.user.uid }).select("members").lean()
    ]);
    const allowedUids = new Set([req.user.uid, ...(currentUser?.following || [])]);
    for (const r of rooms) {
      for (const m of r.members || []) allowedUids.add(m);
    }
    const stories = await Story.find({
      uid: { $in: [...allowedUids] },
      expiresAt: { $gt: new Date() }
    }).select("_id uid mediaType caption musicTitle musicArtist createdAt expiresAt").sort({ createdAt: -1 }).limit(30).lean();
    const uids = [...new Set(stories.map(s => s.uid))];
    const users = await User.find({ uid: { $in: uids } }).select("uid username displayName photoURL").lean();
    const userMap = Object.fromEntries(users.map(u => [u.uid, u]));
    const data = stories.map(s => ({
      ...s,
      author: userMap[s.uid] || { uid: s.uid, displayName: "User", username: "user" }
    }));
    storyMetaCache.set(req.user.uid, { ts: Date.now(), data });
    res.json(data);
  } catch (e) { next(e); }
});

router.get("/stories/:id", async (req, res, next) => {
  try {
    const story = await Story.findById(req.params.id).lean();
    if (!story) return res.status(404).json({ error: "Story not found" });
    const author = await User.findOne({ uid: story.uid }).select("uid username displayName photoURL").lean();
    res.json({ ...story, author: author || { uid: story.uid, displayName: "User", username: "user" } });
  } catch (e) { next(e); }
});

router.get("/stories", async (req, res, next) => {
  try {
    const [currentUser, rooms] = await Promise.all([
      User.findOne({ uid: req.user.uid }).select("following").lean(),
      Room.find({ members: req.user.uid }).select("members").lean()
    ]);
    const allowedUids = new Set([req.user.uid, ...(currentUser?.following || [])]);
    for (const r of rooms) {
      for (const m of r.members || []) allowedUids.add(m);
    }

    const stories = await Story.find({
      uid: { $in: [...allowedUids] },
      expiresAt: { $gt: new Date() }
    }).sort({ createdAt: -1 }).limit(30).lean();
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
    let mediaUrl = String(req.body.mediaUrl || "").trim();
    const mediaType = req.body.mediaType === "video" ? "video" : "image";
    if (mediaUrl.startsWith("data:")) {
      if (isCloudinaryConfigured()) {
        const uploaded = await cloudinary.uploader.upload(mediaUrl, {
          resource_type: mediaType === "video" ? "video" : "image",
          folder: "tickchat/stories",
        });
        mediaUrl = uploaded.secure_url;
      } else {
        const match = mediaUrl.match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          const contentType = match[1];
          const buffer = Buffer.from(match[2], "base64");
          const bucket = getMediaBucket();
          const uploadStream = bucket.openUploadStream(`story-${req.user.uid}-${Date.now()}`, { contentType });
          await new Promise((resolve, reject) => {
            uploadStream.on("finish", resolve);
            uploadStream.on("error", reject);
            uploadStream.end(buffer);
          });
          mediaUrl = `${req.protocol}://${req.get("host")}/api/social/media/${uploadStream.id}`;
        }
      }
    }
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
