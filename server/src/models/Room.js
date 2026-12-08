import mongoose from "mongoose";

const RoomSchema = new mongoose.Schema({
  roomId: { type: String, required: true, unique: true, index: true },
  handle: { type: String, required: true, unique: true, index: true },
  members: { type: [String], required: true, validate: v => v.length <= 2 },
  securityCode: { type: String, required: true },
  securityCodeHistory: {
    type: [
      {
        code: { type: String, required: true },
        assignedAt: { type: Date, default: Date.now }
      }
    ],
    default: []
  },
  createdBy: { type: String, required: true },
  createdAt: { type: Date, default: Date.now, index: true }
});

export default mongoose.model("Room", RoomSchema);
