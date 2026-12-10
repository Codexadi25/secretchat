import mongoose from "mongoose";

const UserSchema = new mongoose.Schema({
  uid: { type: String, required: true, unique: true, index: true },
  email: { type: String, unique: true, sparse: true, lowercase: true, trim: true },
  emailVerified: { type: Boolean, default: false },
  phone: { type: String, unique: true, sparse: true, index: true },
  phoneVerified: { type: Boolean, default: false },
  username: { type: String, unique: true, sparse: true, index: true },
  usernameChangedAt: { type: [Date], default: [] },
  displayName: { type: String, default: "Doraemon" },
  photoURL: { type: String, default: "" },
  bio: { type: String, default: "" },
  followers: { type: [String], default: [] },
  following: { type: [String], default: [] },
  createdAt: { type: Date, default: Date.now }
}, { timestamps: true });

export default mongoose.model("User", UserSchema);
