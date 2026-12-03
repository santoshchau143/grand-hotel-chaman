"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Menu, UserRound, X } from "lucide-react";
import { useState } from "react";
import Brand from "./Brand";

const links = [["/", "Home"], ["/rooms", "Rooms"], ["/services", "Services"], ["/contact", "Contact"]];

export default function Navbar({ guestName }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const signedIn = typeof guestName === "string";
  const initial = signedIn ? Array.from(guestName.trim())[0]?.toUpperCase() : undefined;
  const account = signedIn ? ["/my-bookings", "My bookings"] : ["/login", "Guest sign-in"];
  return (
    <header className="site-header">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <div className="shell nav-wrap">
        <Brand />
        <nav className={open ? "site-nav open" : "site-nav"} aria-label="Main navigation" id="site-nav">
          {[...links, account].map(([href, label]) => (
            <Link key={href} href={href} onClick={() => setOpen(false)} aria-current={path === href ? "page" : undefined}>
              {label}
            </Link>
          ))}
          {!signedIn && <Link href="/admin/login" onClick={() => setOpen(false)} className="button button-light nav-admin">Admin Login</Link>}
        </nav>
        <Link href="/booking" onClick={() => setOpen(false)} className="button button-gold nav-book" aria-label="Book your stay">
          <CalendarDays size={18} /><span>Book<span className="nav-book-extra"> your stay</span></span>
        </Link>
        {signedIn && <Link href="/profile" onClick={() => setOpen(false)} className="nav-profile"
          aria-label="My profile" aria-current={path === "/profile" ? "page" : undefined}>
          <span className="nav-profile-avatar" aria-hidden="true">{initial || <UserRound size={19} />}</span>
          <span className="nav-profile-label">My profile</span>
        </Link>}
        <button className="menu-toggle" type="button" aria-expanded={open} aria-controls="site-nav" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)}>
          {open ? <X /> : <Menu />}
        </button>
      </div>
    </header>
  );
}
