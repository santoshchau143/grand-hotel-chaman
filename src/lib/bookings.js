import { createHash, randomBytes } from "node:crypto";
import Room from "../models/Room.js";
import Booking from "../models/Booking.js";
import Payment from "../models/Payment.js";
import { connectDB, transaction } from "./mongodb.js";
import { blockingBookings, bookingRoomFilter } from "./rooms.js";
import { stayDates } from "./dates.js";
import { field, integer, objectId, phone, RequestError } from "./http.js";
import { hotelToday, maxGuestsPerRoom, maxRoomsPerBooking, nightMs } from "./hotel.js";

const holdMinutes = 15;

async function lockRoom(roomId, session, activeOnly = true) {
  const filter = { _id: roomId };
  if (activeOnly) filter.active = true;
  // Writing the room document serializes transactions that can allocate it.
  return Room.findOneAndUpdate(filter, { $inc: { reservationVersion: 1 } }, { session });
}

async function lockRooms(roomIds, session, activeOnly = true) {
  // All reservations lock rooms in the same order within a single transaction.
  const rooms = [];
  for (const id of roomIds) rooms.push(await lockRoom(id, session, activeOnly));
  return rooms;
}

export function bookingRooms(booking) {
  return booking.rooms?.length ? booking.rooms : [{
    room: booking.room, roomNumber: booking.roomNumber, roomType: booking.roomType, price: booking.price,
  }];
}

export function bookingRoomLabels(booking) {
  return bookingRooms(booking).map(({ roomNumber, roomType }) => [roomNumber, roomType].filter(Boolean).join(" · "));
}

function reservedRoomIds(booking) {
  return bookingRooms(booking).map(({ room }) => String(room)).sort();
}

async function hasConflict(booking, session) {
  return Boolean(await Booking.exists({
    _id: { $ne: booking._id },
    $and: [bookingRoomFilter(reservedRoomIds(booking)), blockingBookings(booking)],
  }).session(session));
}

export async function syncPayment(booking, session) {
  await Payment.updateOne({ booking: booking._id }, {
    $set: {
      method: booking.method, amount: booking.amount, status: booking.paymentStatus,
      ...(booking.orderId && { orderId: booking.orderId }),
      ...(booking.paymentId && { paymentId: booking.paymentId }),
    },
  }, { upsert: true, session });
}

function requestedRooms(input) {
  const entries = input.rooms === undefined ? [{ id: input.room, expectedPrice: input.expectedPrice }] : input.rooms;
  if (!Array.isArray(entries) || !entries.length || entries.length > maxRoomsPerBooking) {
    throw new RequestError(`Choose 1 to ${maxRoomsPerBooking} rooms per booking.`);
  }
  const rooms = entries.map((entry) => ({
    id: objectId(entry?.id).toLowerCase(),
    expectedPrice: integer(entry?.expectedPrice, "nightly rate", 100, 10000000),
  })).sort((first, second) => first.id.localeCompare(second.id));
  if (new Set(rooms.map(({ id }) => id)).size !== rooms.length) throw new RequestError("Choose each room only once.");
  return rooms;
}

function bookingInput(input, method) {
  const { checkIn, checkOut, nights } = stayDates(input);
  const requestKey = field(input.requestKey, "booking request", 36);
  if (!/^[a-f\d-]{36}$/i.test(requestKey)) throw new RequestError("Start a new booking request.");
  const checkoutKey = field(input.checkoutKey, "checkout reference", 36, false);
  if (checkoutKey && !/^[a-f\d-]{36}$/i.test(checkoutKey)) throw new RequestError("Start a new checkout.");
  const previousRequestKey = field(input.previousRequestKey, "previous booking request", 36, false);
  if (previousRequestKey && !/^[a-f\d-]{36}$/i.test(previousRequestKey)) throw new RequestError("Start a new checkout.");
  const rooms = requestedRooms(input);
  const data = {
    name: field(input.name, "full name", 100),
    phone: phone(input.phone),
    room: input.rooms === undefined ? input.room : rooms[0].id,
    guests: integer(input.guests, "number of guests", 1, maxGuestsPerRoom * rooms.length),
    notes: field(input.notes, "special request", 1000, false),
    checkIn, checkOut, method,
  };
  const rates = rooms.length === 1 ? { expectedPrice: rooms[0].expectedPrice } : { rooms };
  const fingerprint = createHash("sha256").update(JSON.stringify({ ...data, ...rates })).digest("hex");
  return { data, fingerprint, requestKey, checkoutKey, previousRequestKey, nights, rooms };
}

export async function createBooking(input, method, guestAccount) {
  const { data, fingerprint, requestKey, checkoutKey, previousRequestKey, nights, rooms } = bookingInput(input, method);
  const roomIds = rooms.map(({ id }) => id);
  function reuse(booking) {
    if (String(booking.guestAccount) !== guestAccount) {
      throw new RequestError("Start a new booking request.", 409);
    }
    if (booking.fingerprint !== fingerprint) throw new RequestError("Start a new request to change booking details.", 409);
    return booking;
  }
  try {
    return await transaction(async (session) => {
      const previous = await Booking.findOne({ requestKey }).select("+token +fingerprint").session(session);
      if (previous) return reuse(previous);
      const lockedRooms = await lockRooms(roomIds, session);
      if (lockedRooms.some((room) => !room || room.demo && method !== "counter")) {
        throw new RequestError("One or more selected rooms are unavailable for this booking.", 409);
      }
      if (lockedRooms.reduce((capacity, room) => capacity + room.capacity, 0) < data.guests) {
        throw new RequestError("Choose rooms with enough space for all guests.", 409);
      }
      if (lockedRooms.some((room, index) => room.price !== rooms[index].expectedPrice)) {
        throw new RequestError("A nightly rate changed. Check availability again to see the new price.", 409);
      }
      if (checkoutKey || previousRequestKey) {
        const attempts = [
          ...(checkoutKey ? [{ checkoutKey }] : []),
          ...(previousRequestKey ? [{ requestKey: previousRequestKey, checkoutKey: { $exists: false } }] : []),
        ];
        const previousAttempt = await Booking.findOne({
          $or: attempts, guestAccount, room: data.room, checkIn: data.checkIn, checkOut: data.checkOut,
          status: { $in: ["Pending", "Confirmed"] },
          ...(rooms.length > 1
            ? { "rooms.room": { $all: roomIds }, rooms: { $size: roomIds.length } }
            : { "rooms.0": { $exists: false } }),
        }).session(session);
        if (previousAttempt?.status === "Confirmed") {
          throw new RequestError("This stay is already confirmed. Open My bookings to view your receipt.", 409);
        }
        if (previousAttempt) {
          previousAttempt.status = "Cancelled";
          previousAttempt.holdUntil = undefined;
          await previousAttempt.save({ session });
          await syncPayment(previousAttempt, session);
        }
      }
      const snapshots = lockedRooms.map(({ _id, number, type, price }) => ({
        room: _id, roomNumber: number, roomType: type, price,
      }));
      const price = snapshots.reduce((total, room) => total + room.price, 0);
      const booking = new Booking({
        ...data, guestAccount, fingerprint, requestKey, token: randomBytes(24).toString("hex"),
        ...(checkoutKey && { checkoutKey }),
        ...(snapshots.length > 1 && { rooms: snapshots }),
        roomNumber: snapshots[0].roomNumber, roomType: snapshots[0].roomType, price, amount: price * nights,
        ...(method === "counter"
          ? { status: "Confirmed", staffNotificationAt: new Date() }
          : { holdUntil: new Date(Date.now() + holdMinutes * 60_000) }),
      });
      if (await hasConflict(booking, session)) throw new RequestError("One or more rooms have already been booked. Check availability again.", 409);
      await booking.save({ session });
      await syncPayment(booking, session);
      return booking;
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const previous = await Booking.findOne({ requestKey }).select("+token +fingerprint");
    if (!previous) throw error;
    return reuse(previous);
  }
}

export function bookingStatus(booking) {
  if (booking.status === "Pending" && booking.method !== "counter" && +new Date(booking.holdUntil) <= Date.now()) {
    return "Expired";
  }
  return booking.status;
}

export function paymentStatusLabel({ method, status, paymentStatus }) {
  return method === "counter" && status === "Confirmed" && paymentStatus === "Unpaid" ? "Payment pending" : paymentStatus;
}

export function reference(booking) {
  return "GHC-" + String(booking._id).toUpperCase();
}

export function receiptPath(booking) {
  return "/booking-success?ref=" + booking.token;
}

export async function findReceipt(token) {
  if (!/^[a-f\d]{48}$/.test(token ?? "") || !process.env.MONGODB_URI) return null;
  await connectDB();
  return Booking.findOne({ token }).lean();
}

export function guestBookings(guestId, limit, skip = 0) {
  return Booking.find({ guestAccount: guestId })
    .select("room roomNumber roomType rooms status paymentStatus method amount price guests checkIn checkOut holdUntil +token")
    .sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean();
}

export function receiptDetails(booking) {
  return {
    reference: reference(booking), status: bookingStatus(booking),
    paymentStatus: booking.paymentStatus, method: booking.method,
    amount: booking.amount, price: booking.price, rooms: bookingRooms(booking), guests: booking.guests,
    checkIn: booking.checkIn, checkOut: booking.checkOut,
    nights: (Date.parse(booking.checkOut) - Date.parse(booking.checkIn)) / nightMs,
  };
}

export async function adminBooking(id, action) {
  if (!["confirm", "cancel", "release", "paid", "refunded"].includes(action)) throw new RequestError("Invalid booking action.");
  return transaction(async (session) => {
    const booking = await Booking.findById(id).session(session);
    if (!booking) throw new RequestError("Booking not found.", 404);
    if (action === "confirm") {
      if (booking.method !== "counter" || booking.status !== "Pending" || booking.checkIn < hotelToday()) {
        throw new RequestError("Only upcoming, pending counter bookings can be confirmed.", 409);
      }
      const rooms = await lockRooms(reservedRoomIds(booking), session);
      if (rooms.some((room) => !room) || await hasConflict(booking, session)) {
        throw new RequestError("One or more rooms are already reserved or unavailable.", 409);
      }
      booking.status = "Confirmed";
    }
    if (action === "cancel") {
      if (booking.status === "Cancelled") return booking;
      await lockRooms(reservedRoomIds(booking), session, false);
      booking.status = "Cancelled";
      booking.holdUntil = undefined;
      if (booking.paymentStatus === "Paid") booking.paymentStatus = "Refund required";
    }
    if (action === "release") {
      if (booking.releasedAt) return booking;
      if (booking.status !== "Confirmed") throw new RequestError("Only a confirmed booking can be released.", 409);
      await lockRooms(reservedRoomIds(booking), session, false);
      booking.releasedAt = new Date();
    }
    if (action === "paid") {
      if (booking.method !== "counter" || booking.status !== "Confirmed" || booking.paymentStatus !== "Unpaid") {
        throw new RequestError("Only unpaid, confirmed counter bookings can be marked paid.", 409);
      }
      booking.paymentStatus = "Paid";
    }
    if (action === "refunded") {
      if (booking.paymentStatus !== "Refund required") throw new RequestError("This booking does not have a refund to record.", 409);
      booking.paymentStatus = "Refunded";
    }
    await booking.save({ session });
    await syncPayment(booking, session);
    return booking;
  });
}

export async function settlePayment(payment) {
  return transaction(async (session) => {
    const booking = await Booking.findOne({ orderId: payment.order_id }).select("+token").session(session);
    if (!booking) return null;
    if (payment.status !== "captured" || payment.currency !== "INR" || payment.amount !== booking.amount) {
      throw new RequestError("Payment has not been captured for the booking amount.", 409);
    }
    if (booking.paymentId) {
      if (booking.paymentId !== payment.id) throw new RequestError("This order already has a recorded payment.", 409);
      return booking;
    }
    const rooms = await lockRooms(reservedRoomIds(booking), session, false);
    const validStay = booking.status === "Pending" && booking.checkIn >= hotelToday();
    const hasHold = booking.holdUntil && +booking.holdUntil > Date.now();
    const canConfirm = validStay && rooms.every((room) => room && (room.active || hasHold)) && !await hasConflict(booking, session);
    const matchingMethod = payment.method === booking.method;
    booking.paymentId = payment.id;
    booking.holdUntil = undefined;
    booking.status = canConfirm && matchingMethod ? "Confirmed" : "Cancelled";
    booking.paymentStatus = canConfirm && matchingMethod ? "Paid" : "Refund required";
    if (booking.status === "Confirmed") booking.staffNotificationAt = new Date();
    await booking.save({ session });
    await syncPayment(booking, session);
    return booking;
  });
}
