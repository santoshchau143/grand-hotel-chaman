import Link from "next/link";
import { notFound } from "next/navigation";
import GuestBookingList from "@/components/GuestBookingList";
import PageIntro from "@/components/PageIntro";
import { guestBookings } from "@/lib/bookings";
import { guestPage } from "@/lib/guests";
import { normalizeGuestPhone } from "@/lib/guest-phone";
import Guest from "@/models/Guest";

export const metadata = { title: "My Profile", robots: { index: false } };

export default async function ProfilePage() {
  const { id } = await guestPage("/profile");
  const [account, bookings] = await Promise.all([
    Guest.findById(id).select("name phone recoveryPhone").lean(),
    guestBookings(id, 3),
  ]);
  if (!account) notFound();
  const phone = normalizeGuestPhone(account.phone);

  return <>
    <PageIntro label="Guest account" title="My profile" />
    <section className="section"><div className="shell guest-profile">
      <section className="panel form-stack" aria-labelledby="profile-details">
        <h2 id="profile-details">Account details</h2>
        <dl className="profile-details">
          <div><dt>Full name</dt><dd>{account.name}</dd></div>
          <div><dt>Mobile number</dt><dd>{phone || "No mobile number added"}</dd></div>
          <div><dt>SMS recovery</dt><dd>{phone && account.recoveryPhone === phone ? "Verified" : "Verification required"}</dd></div>
        </dl>
        <div className="actions guest-tools">
          <Link href="/recovery-phone" className="button button-outline">Manage mobile number</Link>
          <form action="/api/guest/logout" method="post"><button className="button button-dark">Sign out</button></form>
        </div>
      </section>
      <section className="form-stack" aria-labelledby="profile-bookings">
        <div className="section-heading profile-bookings-heading">
          <h2 id="profile-bookings">Recent bookings</h2>
          <Link href="/my-bookings" className="button button-outline">View full booking history</Link>
        </div>
        <GuestBookingList bookings={bookings} heading="h3" />
      </section>
    </div></section>
  </>;
}
