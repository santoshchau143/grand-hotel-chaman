import Link from "next/link";
import { notFound } from "next/navigation";
import PageIntro from "@/components/PageIntro";
import RecoveryForm from "@/components/RecoveryForm";
import GuestPhoneChange from "@/components/GuestPhoneChange";
import { guestPage } from "@/lib/guests";
import { normalizeGuestPhone } from "@/lib/guest-phone";
import { recoveryChannels } from "@/lib/otp-delivery";
import Guest from "@/models/Guest";

export const metadata = { title: "Password Recovery Settings", robots: { index: false } };

export default async function RecoveryPhonePage() {
  const { id } = await guestPage("/recovery-phone");
  const { sms } = recoveryChannels();
  const account = await Guest.findById(id).select("phone recoveryPhone").lean();
  if (!account) notFound();
  const phone = normalizeGuestPhone(account.phone);
  return <>
    <PageIntro title="Account recovery">Manage your sign-in number and verify it for SMS password recovery.</PageIntro>
    <section className="section"><div className="shell guest-auth form-stack">
      <section className="panel form-stack">
        <h2>Verify your mobile number</h2>
        {!phone ? <p>Add a mobile number below.</p>
          : account.recoveryPhone === phone ? <p className="notice success">{phone} is verified.</p>
            : sms ? <RecoveryForm endpoint="/api/guest/recovery-phone" label="mobile number" destination={phone} />
              : <p className="notice">SMS verification is currently unavailable.</p>}
      </section>
      <div className="panel form-stack">
        <h2>Change your sign-in number</h2>
        {sms ? <GuestPhoneChange /> : <p className="notice">SMS verification is currently unavailable.</p>}
      </div>
      <Link className="text-link" href="/my-bookings">Back to my bookings</Link>
    </div></section>
  </>;
}
