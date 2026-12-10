import { Router } from "express";
import { randomBytes, randomUUID } from "node:crypto";
import Room from "../models/Room.js";
import User from "../models/User.js";
import EncryptedMessage from "../models/EncryptedMessage.js";

const router = Router();
const CODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

function generateSecurityCode() {
  const bytes = randomBytes(36);
  let code = "";
  for (let i = 0; i < 36; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

function generateDefaultHandle() {
  return `chat_${randomBytes(3).toString("hex")}`;
}

function normalizeHandle(raw) {
  return String(raw || "")
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();
}

function isValidHandle(handle) {
  return /^[a-z0-9._]{3,30}$/.test(handle);
}

router.get("/", async (req, res, next) => {
  try {
    const rooms = await Room.find({ members: req.user.uid, hiddenBy: { $ne: req.user.uid } }).sort({ createdAt: -1 });
    const otherUids = [...new Set(
      rooms.flatMap(r => (r.members || []).filter(m => m !== req.user.uid))
    )];
    const peers = otherUids.length
      ? await User.find({ uid: { $in: otherUids } }).select("uid username displayName photoURL").lean()
      : [];
    const peerMap = new Map(peers.map(p => [p.uid, p]));

    const withCounts = await Promise.all(
      rooms.map(async r => {
        const otherUid = (r.members || []).length === 2 ? r.members.find(m => m !== req.user.uid) : null;
        return {
          roomId: r.roomId,
          handle: r.handle,
          members: r.members,
          createdBy: r.createdBy,
          code: r.securityCode,
          peer: otherUid ? peerMap.get(otherUid) || null : null,
          messageCount: await EncryptedMessage.countDocuments({ roomId: r.roomId }),
          createdAt: r.createdAt
        };
      })
    );
    res.json(withCounts);
  } catch (e) { next(e); }
});

router.post("/", async (req, res, next) => {
  try {
    const recipientUid = String(req.body?.recipientUid || "").trim();
    const peer = recipientUid && recipientUid !== req.user.uid
      ? await User.findOne({ uid: recipientUid }).select("uid username displayName photoURL").lean()
      : null;
    if (recipientUid && recipientUid !== req.user.uid) {
      const existingDirect = await Room.findOne({
        members: { $all: [req.user.uid, recipientUid], $size: 2 }
      });
      if (existingDirect) {
        return res.json({
          roomId: existingDirect.roomId,
          handle: existingDirect.handle,
          members: existingDirect.members,
          createdBy: existingDirect.createdBy,
          code: existingDirect.securityCode,
          peer
        });
      }
    }

    const roomId = randomUUID();
    const securityCode = generateSecurityCode();
    let handle = normalizeHandle(req.body?.handle);
    if (handle) {
      if (!isValidHandle(handle)) {
        return res.status(400).json({ error: "Chatroom ID must be 3-30 characters (letters, numbers, . or _)." });
      }
      const existing = await Room.findOne({ handle });
      if (existing) return res.status(409).json({ error: "That Chatroom ID is already taken." });
    } else {
      handle = generateDefaultHandle();
    }
    const members = recipientUid && recipientUid !== req.user.uid ? [req.user.uid, recipientUid] : [req.user.uid];
    const room = await Room.create({
      roomId,
      handle,
      members,
      securityCode,
      securityCodeHistory: [{ code: securityCode, assignedAt: new Date() }],
      createdBy: req.user.uid
    });
    res.status(201).json({ roomId: room.roomId, handle: room.handle, members: room.members, createdBy: room.createdBy, code: room.securityCode });
  } catch (e) { next(e); }
});

router.post("/join", async (req, res, next) => {
  try {
    const raw = String(req.body.roomId || req.body.handle || "").trim();
    const asHandle = normalizeHandle(raw);
    const room = await Room.findOne({ $or: [{ roomId: raw }, { handle: asHandle }] });
    if (!room) return res.status(404).json({ error: "Room not found" });
    if (!room.securityCode) {
      const securityCode = generateSecurityCode();
      room.securityCode = securityCode;
      room.securityCodeHistory.push({ code: securityCode, assignedAt: new Date() });
    }
    if (room.members.includes(req.user.uid)) {
      if (room.isModified()) await room.save();
      const otherUid = room.members.length === 2 ? room.members.find(m => m !== req.user.uid) : null;
      const peer = otherUid ? await User.findOne({ uid: otherUid }).select("uid username displayName photoURL").lean() : null;
      return res.json({ roomId: room.roomId, handle: room.handle, members: room.members, createdBy: room.createdBy, code: room.securityCode, peer });
    }
    if (room.members.length >= 2) return res.status(409).json({ error: "This room already has two members" });
    room.members.push(req.user.uid);
    await room.save();
    const otherUid = room.members.length === 2 ? room.members.find(m => m !== req.user.uid) : null;
    const peer = otherUid ? await User.findOne({ uid: otherUid }).select("uid username displayName photoURL").lean() : null;
    res.json({ roomId: room.roomId, handle: room.handle, members: room.members, createdBy: room.createdBy, code: room.securityCode, peer });
  } catch (e) { next(e); }
});

router.patch("/:roomId/handle", async (req, res, next) => {
  try {
    const room = await Room.findOne({ roomId: req.params.roomId, members: req.user.uid });
    if (!room) return res.status(404).json({ error: "Room not found" });
    const handle = normalizeHandle(req.body?.handle);
    if (!isValidHandle(handle)) {
      return res.status(400).json({ error: "Chatroom ID must be 3-30 characters (letters, numbers, . or _)." });
    }
    const taken = await Room.findOne({ handle, roomId: { $ne: room.roomId } });
    if (taken) return res.status(409).json({ error: "That Chatroom ID is already taken." });
    room.handle = handle;
    await room.save();
    res.json({ roomId: room.roomId, handle: room.handle });
  } catch (e) { next(e); }
});

router.delete("/:roomId", async (req, res, next) => {
  try {
    const room = await Room.findOneAndUpdate(
      { roomId: req.params.roomId, members: req.user.uid },
      { $addToSet: { hiddenBy: req.user.uid } },
      { new: true }
    );
    if (!room) return res.status(404).json({ error: "Room not found" });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

export default router;
