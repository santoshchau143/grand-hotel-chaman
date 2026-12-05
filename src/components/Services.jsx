import ServiceCard from "./ServiceCard";
import { services } from "@/lib/hotel";

export default function Services({ heading = "h3" }) {
  return <div className="service-grid">
    {services.map((service) => <ServiceCard key={service.name} service={service} heading={heading} />)}
  </div>;
}
