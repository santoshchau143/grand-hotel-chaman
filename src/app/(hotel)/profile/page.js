import Link from "next/link";
import { notFound } from "next/navigation";
import GuestBookingList from "@/components/GuestBookingList";
import PageIntro from "@/components/PageIntro";
import { guestBookings } from "@/lib/bookings";
import { guestPage } from "@/lib/guests";
import Guest from "@/models/Guest";

export const metadata = { title: "My Profile", robots: { index: false } };

export default async function ProfilePage() {
  const { id } = await guestPage("/profile");
  const [account, bookings] = await Promise.all([
    Guest.findById(id).select("name phone email recoveryEmail recoveryPhone").lean(),
    guestBookings(id, 3),
  ]);
  if (!account) notFound();

  return <>
    <PageIntro label="Guest account" title="My profile" />
    <section className="section"><div className="shell guest-profile">
      <section className="panel form-stack" aria-labelledby="profile-details">
        <h2 id="profile-details">Account details</h2>
        <dl className="profile-details">
          <div><dt>Full name</dt><dd>{account.name}</dd></div>
          <div><dt>Mobile number</dt><dd>{account.phone ? "+91 " + account.phone : "No mobile number added"}</dd></div>
          <div><dt>Email address</dt><dd>{account.email}</dd></div>
          {account.recoveryEmail === account.email && <div><dt>Email recovery</dt><dd>Verified</dd></div>}
          {account.phone && account.recoveryPhone === "+91" + account.phone && <div><dt>SMS recovery</dt><dd>Verified phone ending in {account.phone.slice(-4)}</dd></div>}
        </dl>
        <div className="actions guest-tools">
          <Link href="/recovery-phone" className="button button-outline">Manage password recovery</Link>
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
