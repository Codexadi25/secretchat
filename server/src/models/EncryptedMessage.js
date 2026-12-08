import mongoose from "mongoose";

const EncryptedMessageSchema = new mongoose.Schema({
  messageId: { type: String, required: true, unique: true, index: true },
  roomId: { type: String, required: true, index: true },
  senderId: { type: String, required: true },
  recipientId: { type: String, required: true },
  envelope: { type: Object, required: true }, // ciphertext, nonce, salt, version only
  createdAt: { type: Date, required: true }
}, { versionKey: false });

export default mongoose.model("EncryptedMessage", EncryptedMessageSchema);
