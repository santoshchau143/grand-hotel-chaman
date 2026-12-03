import Link from "next/link";
import { notFound } from "next/navigation";
import PageIntro from "@/components/PageIntro";
import RecoveryContacts from "@/components/RecoveryContacts";
import SignInPhoneForm from "@/components/SignInPhoneForm";
import { guestPage } from "@/lib/guests";
import { recoveryChannels } from "@/lib/otp-delivery";
import Guest from "@/models/Guest";

export const metadata = { title: "Password Recovery Settings", robots: { index: false } };

export default async function RecoveryPhonePage() {
  const { id } = await guestPage("/recovery-phone");
  const channels = recoveryChannels();
  const account = await Guest.findById(id).select("email phone recoveryEmail recoveryPhone").lean();
  if (!account) notFound();
  return <>
    <PageIntro title="Account recovery">Manage your sign-in number and verify your recovery contacts.</PageIntro>
    <section className="section"><div className="shell guest-auth form-stack">
      <div className="panel form-stack">
        <h2>Sign-in number</h2>
        <p>Use this number or your account email to sign in.</p>
        <SignInPhoneForm initialPhone={account?.phone} endpoint="/api/guest/sign-in-phone" />
      </div>
      <RecoveryContacts account={account} channels={channels} apiBase="/api/guest" />
      <Link className="text-link" href="/my-bookings">Back to my bookings</Link>
    </div></section>
  </>;
}
