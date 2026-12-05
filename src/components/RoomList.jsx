import RoomCard from "./RoomCard";
import { roomTypes } from "@/lib/hotel";
import { publicRooms } from "@/lib/rooms";

export default async function RoomList({ heading = "h3" }) {
  const rooms = await publicRooms({ includeAmenities: true }).catch(() => []);
  return <div className="room-grid">{roomTypes.map((type) => (
    <RoomCard key={type} type={type} room={rooms.find((room) => room.type === type)} heading={heading} />
  ))}</div>;
}
