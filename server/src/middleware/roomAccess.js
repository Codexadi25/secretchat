import Room from "../models/Room.js";

export async function requireRoomMember(req, res, next) {
  try {
    const room = await Room.findOne({ roomId: req.params.roomId || req.body.roomId });
    if (!room || !room.members.includes(req.user.uid)) {
      return res.status(404).json({ error: "Room not found" });
    }
    req.room = room;
    next();
  } catch (err) {
    next(err);
  }
}
