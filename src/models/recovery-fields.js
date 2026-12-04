import mongoose from "mongoose";

const challenge = new mongoose.Schema({
  flowVersion: Number,
  requestId: String,
  channel: String,
  destination: String,
  digest: String,
  expiresAt: Date,
  attempts: Number,
  sentAt: Date,
  windowStart: Date,
  sendCount: Number,
  grantDigest: String,
  grantExpiresAt: Date,
}, { _id: false });

export const recoveryFields = {
  sessionVersion: { type: Number, default: 0 },
  passwordChangedAt: { type: Date, select: false },
  recoveryEmail: String,
  recoveryPhone: String,
  recoveryPhoneClaim: { type: String, unique: true, sparse: true, select: false },
  passwordReset: { type: challenge, select: false },
  emailVerification: { type: challenge, select: false },
  phoneVerification: { type: challenge, select: false },
};
