export const hotel = {
  name: "The Grand Hotel Chaman",
  phones: ["7800062260", "9454363099"],
  address: "Beside L.N. TVS, Near Toll Plaza (NH-27), Madawa Nagar, Basti, Uttar Pradesh",
  map: "https://www.google.com/maps/search/?api=1&query=The+Grand+Hotel+Chaman+Basti+Uttar+Pradesh",
};

export const services = [
  { name: "Restaurant", description: "Enjoy a meal with your family and friends.", restaurant: true },
  { name: "Birthday Party", description: "Celebrate birthdays and special moments with your loved ones.", venue: "hall" },
  { name: "Engagement", description: "Host a memorable engagement celebration with both families.", venue: "exterior" },
  { name: "Conference Hall", description: "Organize business meetings, conferences and professional gatherings.", venue: "hall" },
  { name: "Reception", description: "Celebrate your wedding reception with family and friends.", venue: "exterior" },
  { name: "Marriage Party", description: "Host your wedding celebration at The Grand Hotel Chaman.", venue: "exterior" },
];

export const roomTypes = ["AC Room", "Non-AC Room"];
export const maxRoomsPerBooking = 5;
export const maxGuestsPerRoom = 20;
export const photos = { "AC Room": "/images/room-ac.jpg", "Non-AC Room": "/images/bed.jpg" };
export const paymentNames = { upi: "UPI", netbanking: "Net Banking", counter: "Pay at Counter" };
export const nightMs = 86_400_000;

export function hotelToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function datesLabel(value) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC", day: "numeric", month: "short", year: "numeric",
  }).format(new Date(value));
}

export function rupees(paise) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2,
  }).format(paise / 100);
}

export function nextDay(value) {
  const date = new Date(Date.parse(value) + nightMs);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : "";
}
