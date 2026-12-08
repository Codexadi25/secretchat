import mongoose from "mongoose";

const PostSchema = new mongoose.Schema({
  uid: { type: String, required: true, index: true },
  imageUrl: { type: String, required: true },
  caption: { type: String, default: "", maxlength: 300 },
  createdAt: { type: Date, default: Date.now, index: true }
});

export default mongoose.model("Post", PostSchema);
