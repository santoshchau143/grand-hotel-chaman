import Link from "next/link";
import { MapPin, Phone } from "lucide-react";
import Brand from "./Brand";
import { hotel } from "@/lib/hotel";

export default function Footer({ showStaffSignIn }) {
  return (
    <footer className="site-footer">
      <div className="shell footer-main">
        <Brand />
        <div><h2>Find us</h2><a href={hotel.map}><MapPin size={17} />{hotel.address}</a></div>
        <div><h2>Reception · 24 hours</h2>{hotel.phones.map((number) => <a href={"tel:+91" + number} key={number}><Phone size={15} />{number}</a>)}</div>
      </div>
      <div className="shell footer-base"><span>© {new Date().getFullYear()} The Grand Hotel Chaman</span>{showStaffSignIn && <Link href="/admin/login">Staff sign-in</Link>}</div>
    </footer>
  );
}
