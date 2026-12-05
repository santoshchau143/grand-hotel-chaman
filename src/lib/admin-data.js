import { redirect } from "next/navigation";
import Booking from "../models/Booking.js";
import Room from "../models/Room.js";
import Payment from "../models/Payment.js";
import Enquiry from "../models/Enquiry.js";
import Guest from "../models/Guest.js";
import { adminSession } from "./auth.js";
import { connectDB } from "./mongodb.js";
import { bookedRoomIds } from "./rooms.js";
import { hotelToday } from "./hotel.js";

const pageSize = 30;

async function staffData() {
  if (!await adminSession()) redirect("/admin/login");
  await connectDB();
}

export async function dashboardData() {
  await staffData();
  const [total, pending, revenue, bookings] = await Promise.all([
    Booking.countDocuments(),
    Booking.countDocuments({ status: "Pending", $or: [{ method: "counter" }, { holdUntil: { $gt: new Date() } }] }),
    Payment.aggregate([
      { $match: { status: "Paid" } },
      { $group: { _id: "$method", amount: { $sum: "$amount" } } },
    ]),
    Booking.find().sort({ createdAt: -1, _id: -1 }).limit(6).lean(),
  ]);
  return {
    total,
    pending,
    bookings,
    counter: revenue.find(({ _id }) => _id === "counter")?.amount ?? 0,
    online: revenue.filter(({ _id }) => _id !== "counter").reduce((sum, row) => sum + row.amount, 0),
  };
}

export async function staffList(name, pageValue) {
  await staffData();
  const models = { rooms: Room, bookings: Booking, payments: Payment, enquiries: Enquiry, users: Guest };
  const model = models[name];
  const total = await model.countDocuments();
  const last = Math.max(1, Math.ceil(total / pageSize));
  const requested = Number(pageValue);
  const page = Number.isSafeInteger(requested) ? Math.min(last, Math.max(1, requested)) : 1;
  let query = model.find().sort(name === "rooms" ? { number: 1 } : { createdAt: -1, _id: -1 })
    .skip((page - 1) * pageSize).limit(pageSize);
  if (name === "payments") query = query.populate("booking", "name status method");
  if (name === "users") query = query.select("name email phone createdAt");
  const rows = await query.lean();
  if (name !== "rooms" || !rows.length) return { rows, page, last };
  const booked = await bookedRoomIds({ checkIn: hotelToday() }, rows.map(({ _id }) => _id));
  const bookedIds = new Set(booked.map(String));
  return { rows: rows.map((room) => ({ ...room, booked: bookedIds.has(String(room._id)) })), page, last };
}
