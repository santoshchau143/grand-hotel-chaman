import mongoose from "mongoose";

const challenge = new mongoose.Schema({
  requestId: String,
  digest: String,
  expiresAt: Date,
  attempts: Number,
  sentAt: Date,
  windowStart: Date,
  sendCount: Number,
  phone: String,
  grantDigest: String,
  grantExpiresAt: Date,
}, { _id: false });

export const recoveryFields = {
  sessionVersion: { type: Number, default: 0 },
  recoveryPhone: String,
  recoveryPhoneClaim: { type: String, unique: true, sparse: true, select: false },
  recoveryCodeDigests: { type: [String], default: undefined, select: false },
  passwordReset: { type: challenge, select: false },
  phoneVerification: { type: challenge, select: false },
};
