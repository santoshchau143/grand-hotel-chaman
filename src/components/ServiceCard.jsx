import Image from "next/image";
import Link from "next/link";
import { Utensils } from "lucide-react";

const venuePhotos = {
  hall: { src: "/images/hall.jpg", alt: "Indoor event hall at the hotel" },
  exterior: { src: "/images/exterior.jpg", alt: "Outdoor event setup at the hotel" },
};

export default function ServiceCard({ service, heading: Heading }) {
  const { name, description, venue, restaurant } = service;
  const photo = venuePhotos[venue];
  return (
    <article className="service-card">
      <div className="service-image">
        {photo
          ? <Image src={photo.src} alt={photo.alt} fill sizes="(max-width: 639px) 100vw, (max-width: 959px) 50vw, 370px" />
          : <Utensils size={48} strokeWidth={1.15} aria-hidden="true" />}
      </div>
      <div className="service-copy">
        <Heading>{name}</Heading>
        <p>{description}</p>
        <Link className="button button-outline" href={"/contact?event=" + encodeURIComponent(name) + "#enquiry"}>
          {restaurant ? "Contact the restaurant" : "Enquire about this event"}
        </Link>
      </div>
    </article>
  );
}
