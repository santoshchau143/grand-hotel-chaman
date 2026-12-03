import mongoose from "mongoose";
import { recoveryFields } from "./recovery-fields.js";

const schema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  phone: { type: String, required: true, unique: true, sparse: true, match: /^[6-9]\d{9}$/ },
  passwordHash: { type: String, required: true, select: false },
  failedAttempts: { type: Number, default: 0 },
  attemptWindow: Date,
  ...recoveryFields,
}, { timestamps: true });

schema.index({ "passwordReset.requestId": 1 }, { sparse: true });
schema.index({ recoveryPhone: 1 }, { sparse: true });

export default mongoose.models.Guest || mongoose.model("Guest", schema);
