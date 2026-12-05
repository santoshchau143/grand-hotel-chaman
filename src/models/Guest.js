import mongoose from "mongoose";
import { recoveryFields } from "./recovery-fields.js";
import { guestCollection, guestPhoneIndex } from "../lib/guest-constraints.js";
import { guestPhonePattern, normalizeGuestPhone } from "../lib/guest-phone.js";

const schema = new mongoose.Schema({
  name: { type: String, required: true },
  email: String,
  phone: {
    type: String, required: true, unique: true, index: { name: guestPhoneIndex }, match: guestPhonePattern,
    set: (value) => normalizeGuestPhone(value),
  },
  passwordHash: { type: String, required: true, select: false },
  failedAttempts: { type: Number, default: 0 },
  attemptWindow: Date,
  ...recoveryFields,
  phoneChange: recoveryFields.phoneVerification,
}, { timestamps: true, collection: guestCollection, autoIndex: false, autoCreate: false });

schema.index({ "passwordReset.requestId": 1 }, { sparse: true });
schema.index({ recoveryPhone: 1 }, { sparse: true });

export default mongoose.models.Guest || mongoose.model("Guest", schema);
