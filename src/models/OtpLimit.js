import mongoose from "mongoose";

const schema = new mongoose.Schema({
  _id: String,
  count: Number,
  lastRequestAt: Date,
  expiresAt: { type: Date, expires: 0 },
});

export default mongoose.models.OtpLimit || mongoose.model("OtpLimit", schema, "smslimits");
