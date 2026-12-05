import { Clock, MapPin, MessageCircle, Phone } from "lucide-react";
import Link from "next/link";
import EnquiryForm from "@/components/EnquiryForm";
import PageIntro from "@/components/PageIntro";
import { hotel } from "@/lib/hotel";
import { currentGuest } from "@/lib/guests";
import { accountLink } from "@/lib/guest-paths";

export const metadata = { title: "Contact" };

export default async function ContactPage({ searchParams }) {
  const { event } = await searchParams;
  const guest = await currentGuest();
  const enquiryPath = (typeof event === "string" ? "/contact?event=" + encodeURIComponent(event) : "/contact") + "#enquiry";
  const whatsapp = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "91" + hotel.phones[0];
  return <>
    <PageIntro label="The Grand Hotel Chaman" title="Contact us">Get in touch about your stay, restaurant visit or event in Basti.</PageIntro>
    <section className="section"><div className="shell booking-grid contact-grid">
      <div className="panel contact-details">
        <h2>Reception</h2>
        <p><Clock size={19} /> Available 24 hours</p>
        {hotel.phones.map((number) => <a href={"tel:+91" + number} key={number}><Phone size={18} />{number}</a>)}
        <p><MapPin size={19} /> {hotel.address}</p>
        <div className="actions">
          <a className="button button-outline" href={hotel.map}>Get directions</a>
          <a className="button button-dark" href={"https://wa.me/" + whatsapp}><MessageCircle size={18} /> WhatsApp</a>
        </div>
      </div>
      {guest ? <EnquiryForm initialEvent={event} name={guest.name} phone={guest.phone} /> : <div id="enquiry" className="panel form-stack">
        <h2>Service enquiry</h2>
        <Link className="button button-dark form-button" href={accountLink("/login", enquiryPath)}>Sign in to send an enquiry</Link>
      </div>}
    </div></section>
  </>;
}
