import { Router } from "express";
import { randomUUID } from "node:crypto";
import EncryptedMessage from "../models/EncryptedMessage.js";
import Room from "../models/Room.js";
import { rtdbAdmin } from "../config/firebaseAdmin.js";

const router = Router();

router.post("/archive", async (req, res, next) => {
  try {
    const { roomId, recipientId, envelope, createdAt } = req.body;
    if (!roomId || !recipientId || !envelope?.ciphertext || !envelope?.nonce || !envelope?.salt) {
      return res.status(400).json({ error: "Invalid encrypted message envelope" });
    }
    // Explicit membership check avoids accepting arbitrary recipient IDs.
    const validRoom = await Room.findOne({ roomId });
    if (!validRoom || !validRoom.members.includes(req.user.uid) || !validRoom.members.includes(recipientId)) {
      return res.status(403).json({ error: "Sender and recipient must belong to this room" });
    }
    const messageId = randomUUID();
    await EncryptedMessage.create({
      messageId, roomId, senderId: req.user.uid, recipientId,
      envelope, createdAt: createdAt ? new Date(createdAt) : new Date()
    });
    res.status(201).json({ messageId });
  } catch (e) { next(e); }
});

router.post("/deliver", async (req, res, next) => {
  try {
    const { roomId, recipientId, envelope, createdAt } = req.body;
    if (!roomId || !recipientId || !envelope?.ciphertext || !envelope?.nonce || !envelope?.salt) {
      return res.status(400).json({ error: "Invalid encrypted message envelope" });
    }
    const room = await Room.findOne({ roomId });
    if (!room || !room.members.includes(req.user.uid) || !room.members.includes(recipientId)) {
      return res.status(403).json({ error: "Sender and recipient must belong to this room" });
    }
    const recentRef = rtdbAdmin.ref(`rooms/${roomId}/recent`);
    const delivery = await recentRef.push({
      roomId,
      senderId: req.user.uid,
      recipientId,
      envelope,
      createdAt: createdAt || new Date().toISOString()
    });
    const ts = Date.now();
    await Promise.all([
      rtdbAdmin.ref(`userChats/${req.user.uid}/${roomId}`).update({ roomId, lastMessageId: delivery.key, lastActivityAt: ts, lastSenderId: req.user.uid }),
      rtdbAdmin.ref(`userChats/${recipientId}/${roomId}`).update({ roomId, lastMessageId: delivery.key, lastActivityAt: ts, lastSenderId: req.user.uid })
    ]).catch(() => {});
    const snap = await recentRef.orderByKey().once("value");
    const val = snap.val() || {};
    const keys = Object.keys(val);
    if (keys.length > 15) {
      const toArchiveKeys = keys.slice(0, 15);
      const docs = toArchiveKeys.map(k => ({
        roomId,
        senderId: val[k].senderId,
        recipientId: val[k].recipientId,
        envelope: val[k].envelope,
        createdAt: val[k].createdAt ? new Date(val[k].createdAt) : new Date()
      }));
      await EncryptedMessage.insertMany(docs, { ordered: false });
      await Promise.all(toArchiveKeys.map(k => recentRef.child(k).remove()));
    }
    res.status(201).json({ deliveryId: delivery.key });
  } catch (e) { next(e); }
});

router.get("/:roomId/history", async (req, res, next) => {
  try {
    const room = await Room.findOne({ roomId: req.params.roomId, members: req.user.uid });
    if (!room) return res.status(404).json({ error: "Room not found" });
    const limit = Math.max(1, Math.min(30, Number(req.query.limit) || 15));
    const query = { roomId: room.roomId };
    if (req.query.before) {
      query.createdAt = { $lt: new Date(String(req.query.before)) };
    }
    const rows = await EncryptedMessage.find(query).sort({ createdAt: -1 }).limit(limit + 1).lean();
    const hasMore = rows.length > limit;
    const slice = rows.slice(0, limit).reverse();
    const nextCursor = hasMore && slice.length ? slice[0].createdAt : null;
    res.json({ messages: slice, hasMore, nextCursor });
  } catch (e) { next(e); }
});

router.get("/:roomId/export", async (req, res, next) => {
  try {
    const room = await Room.findOne({ roomId: req.params.roomId, members: req.user.uid });
    if (!room) return res.status(404).json({ error: "Room not found" });
    const messages = await EncryptedMessage.find({ roomId: room.roomId }).sort({ createdAt: 1 }).lean();
    res.json({ roomId: room.roomId, exportedAt: new Date().toISOString(), messages });
  } catch (e) { next(e); }
});

router.post("/:roomId/import", async (req, res, next) => {
  try {
    const room = await Room.findOne({ roomId: req.params.roomId, members: req.user.uid });
    if (!room) return res.status(404).json({ error: "Room not found" });
    const rows = Array.isArray(req.body.messages) ? req.body.messages.slice(0, 5000) : [];
    let imported = 0;
    for (const row of rows) {
      if (row.roomId !== room.roomId || !row.messageId || !row.envelope?.ciphertext) continue;
      const senderId = room.members.includes(row.senderId) ? row.senderId : req.user.uid;
      const recipientId = room.members.includes(row.recipientId) ? row.recipientId : room.members.find(x => x !== senderId);
      await EncryptedMessage.updateOne(
        { messageId: row.messageId },
        { $setOnInsert: {
          messageId: row.messageId, roomId: room.roomId, senderId, recipientId,
          envelope: row.envelope, createdAt: new Date(row.createdAt || Date.now())
        }},
        { upsert: true }
      );
      imported++;
    }
    res.json({ imported });
  } catch (e) { next(e); }
});

router.post("/transcribe", async (req, res, next) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return res.status(500).json({ error: "GEMINI_API_KEY is not configured" });
    const raw = String(req.body.audioBase64 || "");
    const base64 = raw.includes(",") ? raw.split(",")[1] : raw;
    const mimeType = String(req.body.mimeType || "audio/webm").split(";")[0].trim();
    if (!base64) return res.status(400).json({ error: "Audio data is required" });

    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: "Transcribe this voice note accurately. Return only the transcription text." },
                { inlineData: { mimeType, data: base64 } }
              ]
            }
          ]
        })
      }
    );
    const data = await resp.json();
    if (!resp.ok) return res.status(resp.status).json({ error: data.error?.message || "Transcription failed" });
    const transcript = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
    res.json({ transcript });
  } catch (e) { next(e); }
});

export default router;
