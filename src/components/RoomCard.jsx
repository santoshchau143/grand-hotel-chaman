import Image from "next/image";
import Link from "next/link";
import { Snowflake, Users, Wind } from "lucide-react";
import { photos, rupees } from "@/lib/hotel";

const descriptions = {
  "AC Room": "An air-conditioned room for a comfortable rest after a day in Basti.",
  "Non-AC Room": "A simple, affordable room for an overnight stop or a longer visit.",
};

export default function RoomCard({ type, room, heading: Heading }) {
  const airConditioned = type === "AC Room";
  const Icon = airConditioned ? Snowflake : Wind;
  const amenities = Array.isArray(room?.amenities) ? room.amenities : [];
  return (
    <article className="room-card">
      <div className={airConditioned ? "room-image room-image-ac" : "room-image"}>
        <Image src={room?.image || photos[type]} alt={type + " at The Grand Hotel Chaman"} fill sizes="(max-width: 639px) 100vw, (max-width: 1100px) 50vw, 550px" />
      </div>
      <div className="room-copy">
        <div className="room-heading">
          <Heading>{type}</Heading>
          <span className="room-icon" aria-hidden><Icon size={21} /></span>
        </div>
        <p>{descriptions[type]}</p>
        {room && <p className="room-meta"><Users size={16} /> Up to {room.capacity} guests</p>}
        {amenities.length > 0 && <ul className="room-amenities">{amenities.map((amenity) => <li key={amenity}>{amenity}</li>)}</ul>}
        <div className="room-bottom">
          <span>{room ? <><strong>{rupees(room.price)}</strong> / night{room.demo && <small>Sample rate</small>}</> : "Check dates and rates"}</span>
          <Link href={"/booking?type=" + encodeURIComponent(type)} className="button button-outline">Check availability</Link>
        </div>
      </div>
    </article>
  );
}
