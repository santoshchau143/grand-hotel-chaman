import Booking from "@/models/Booking";
import Enquiry from "@/models/Enquiry";
import { adminSessionIsCurrent, requireAdmin, requireAdminAccount } from "@/lib/auth";
import { bookingRooms, reference } from "@/lib/bookings";
import { api, json, objectId, RequestError } from "@/lib/http";
import { connectDB } from "@/lib/mongodb";

const limit = 20;
const unread = { staffNotificationAt: { $exists: true } };
const sort = { staffNotificationAt: -1 };
export const maxDuration = 300;

async function unreadNotifications() {
  const [bookings, enquiries] = await Promise.all([
    Booking.find(unread).select("name roomNumber rooms method staffNotificationAt").sort(sort).limit(limit + 1).lean(),
    Enquiry.find(unread).select("name eventType staffNotificationAt").sort(sort).limit(limit + 1).lean(),
  ]);
  const notifications = [
    ...bookings.map((booking) => {
      const rooms = bookingRooms(booking);
      const numbers = rooms.map(({ roomNumber }) => roomNumber).join(", ");
      return {
        id: String(booking._id), type: "booking", at: booking.staffNotificationAt,
        title: booking.method === "counter" ? "New pay-at-counter booking" : "Online room booking confirmed",
        description: `${booking.name} · ${rooms.length === 1 ? "Room" : "Rooms"} ${numbers} · ${reference(booking)}`,
      };
    }),
    ...enquiries.map((enquiry) => ({
      id: String(enquiry._id), type: "enquiry", at: enquiry.staffNotificationAt,
      title: "New service enquiry", description: `${enquiry.name} · ${enquiry.eventType}`,
    })),
  ].sort((first, second) => second.at - first.at);
  return { items: notifications.slice(0, limit), hasMore: notifications.length > limit };
}

export const GET = api(async (request) => {
  const staff = await requireAdminAccount();
  if (request.nextUrl.searchParams.get("stream") !== "1") return unreadNotifications();
  if (process.env.NEXT_PUBLIC_STAFF_NOTIFICATION_POLLING === "1") {
    return new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
  }

  const { connection: { db } } = await connectDB();
  const { operationTime } = await db.command({ ping: 1 });
  const changes = db.watch([{
    $match: {
      "ns.coll": { $in: [Booking.collection.name, Enquiry.collection.name] },
      $or: [
        { operationType: "insert", "fullDocument.staffNotificationAt": { $exists: true } },
        { operationType: "update", "updateDescription.updatedFields.staffNotificationAt": { $exists: true } },
        { operationType: "update", "updateDescription.removedFields": "staffNotificationAt" },
      ],
    },
  }], { startAtOperationTime: operationTime });

  const encoder = new TextEncoder();
  let stop;
  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      let heartbeat;
      let expiry;
      stop = (closeStream = true) => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        clearTimeout(expiry);
        request.signal.removeEventListener("abort", stop);
        void changes.close().catch(() => {});
        if (closeStream) controller.close();
      };
      const write = (message) => {
        if (!closed) controller.enqueue(encoder.encode(message));
      };
      const sendSnapshot = async () => {
        const data = await unreadNotifications();
        if (!await adminSessionIsCurrent(staff)) return stop();
        write("data: " + JSON.stringify(data) + "\n\n");
      };

      if (request.signal.aborted) return stop();
      request.signal.addEventListener("abort", stop, { once: true });
      heartbeat = setInterval(() => write(": keepalive\n\n"), 25_000);
      expiry = setTimeout(stop, 270_000);
      write("retry: 5000\n\n");
      void (async () => {
        try {
          // Resume from before the initial read so writes during it are still observed.
          await sendSnapshot();
          while (!closed && await changes.next()) {
            if (closed) break;
            await sendSnapshot();
          }
        } catch (error) {
          if (!closed) console.error("Admin notification stream:", error.name);
        } finally {
          stop();
        }
      })();
    },
    cancel() {
      stop?.(false);
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "private, no-cache, no-transform" },
  });
});

export const PATCH = api(async (request) => {
  await requireAdmin();
  const { id, type } = await json(request);
  if (type !== "booking" && type !== "enquiry") throw new RequestError("Invalid notification type.");
  const recordId = objectId(id);
  const model = type === "booking" ? Booking : Enquiry;
  await connectDB();
  await model.updateOne({ _id: recordId, ...unread }, { $unset: { staffNotificationAt: 1 } }, { timestamps: false });
  return { success: true };
});
