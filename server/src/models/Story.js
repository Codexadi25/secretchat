import mongoose from "mongoose";

const StorySchema = new mongoose.Schema({
  uid: { type: String, required: true, index: true },
  mediaUrl: { type: String, required: true },
  mediaType: { type: String, enum: ["image", "video"], default: "image" },
  caption: { type: String, default: "", maxlength: 200 },
  musicTitle: { type: String, default: "" },
  musicArtist: { type: String, default: "" },
  musicPreviewUrl: { type: String, default: "" },
  musicStartSec: { type: Number, default: 0 },
  musicDurationSec: { type: Number, default: 15, min: 5, max: 60 },
  views: {
    type: [
      {
        uid: String,
        displayName: String,
        username: String,
        viewedAt: { type: Date, default: Date.now }
      }
    ],
    default: []
  },
  reactions: {
    type: [
      {
        uid: String,
        displayName: String,
        emoji: String,
        reactedAt: { type: Date, default: Date.now }
      }
    ],
    default: []
  },
  createdAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true, index: { expires: 0 } }
});

export default mongoose.model("Story", StorySchema);
