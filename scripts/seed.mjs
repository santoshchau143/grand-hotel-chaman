import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "../src/lib/mongodb.js";
import Admin from "../src/models/Admin.js";
import Booking from "../src/models/Booking.js";
import Enquiry from "../src/models/Enquiry.js";
import Guest from "../src/models/Guest.js";
import OtpLimit from "../src/models/OtpLimit.js";
import Payment from "../src/models/Payment.js";
import Room from "../src/models/Room.js";
import { photos } from "../src/lib/hotel.js";
import { normalizeIndianMobile } from "../src/lib/phone.js";

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;
if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
  throw new Error("Set a valid ADMIN_EMAIL.");
}

try {
  await connectDB();
  await Promise.all([Admin, Booking, Enquiry, Guest, Payment, Room, OtpLimit].map((model) => model.init()));
  if (!await Admin.exists({ email })) {
    const phone = normalizeIndianMobile(process.env.ADMIN_PHONE);
    if (!phone) throw new Error("Set ADMIN_PHONE to a valid Indian mobile number to create a new administrator.");
    if (!password || password.trim() !== password || password.length < 12 || Buffer.byteLength(password) > 72) {
      throw new Error("Set ADMIN_PASSWORD (12 to 72 bytes with no surrounding whitespace) to create a new administrator.");
    }
    await Admin.updateOne({ email }, {
      $setOnInsert: { email, phone, passwordHash: await bcrypt.hash(password, 12) },
    }, { upsert: true });
  }
  console.log("Administrator is ready. Existing passwords were preserved.");

  if (process.argv.includes("--demo-rooms")) {
    const demo = [
      { number: "DEMO-AC", type: "AC Room", price: 150000, capacity: 3 },
      { number: "DEMO-NONAC", type: "Non-AC Room", price: 90000, capacity: 2 },
    ];
    await Room.bulkWrite(demo.map((room) => ({
      updateOne: {
        filter: { number: room.number },
        update: { $setOnInsert: { ...room, image: photos[room.type], active: true, demo: true } },
        upsert: true,
      },
    })));
    console.log("Sample inventory is ready. Sample rooms accept Pay at Counter only.");
  }
} finally {
  await mongoose.disconnect();
}
