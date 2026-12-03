import Link from "next/link";
import { notFound } from "next/navigation";
import GuestBookingList from "@/components/GuestBookingList";
import RecoveryCodes from "@/components/RecoveryCodes";
import PageIntro from "@/components/PageIntro";
import { guestBookings } from "@/lib/bookings";
import { guestPage } from "@/lib/guests";
import { recoveryChannels } from "@/lib/otp-delivery";
import Guest from "@/models/Guest";

export const metadata = { title: "My Profile", robots: { index: false } };

export default async function ProfilePage() {
  const { id } = await guestPage("/profile");
  const [account, bookings] = await Promise.all([
    Guest.findById(id).select("name phone email recoveryPhone").lean(),
    guestBookings(id, 3),
  ]);
  if (!account) notFound();
  const canSetUpSms = recoveryChannels().sms && !account.recoveryPhone;

  return <>
    <PageIntro label="Guest account" title="My profile" />
    <section className="section"><div className="shell guest-profile">
      <section className="panel form-stack" aria-labelledby="profile-details">
        <h2 id="profile-details">Account details</h2>
        <dl className="profile-details">
          <div><dt>Full name</dt><dd>{account.name}</dd></div>
          <div><dt>Mobile number</dt><dd>{account.phone ? "+91 " + account.phone : "No mobile number added"}</dd></div>
          <div><dt>Email address</dt><dd>{account.email}</dd></div>
          {account.recoveryPhone && <div><dt>SMS recovery</dt><dd>Verified phone ending in {account.recoveryPhone.slice(-4)}</dd></div>}
        </dl>
        <div className="actions guest-tools">
          <Link href="/recovery-phone" className="button button-outline">{canSetUpSms ? "Set up SMS recovery" : "Manage account phone"}</Link>
          <form action="/api/guest/logout" method="post"><button className="button button-dark">Sign out</button></form>
        </div>
        <RecoveryCodes />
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
