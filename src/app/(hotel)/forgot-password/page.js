import Link from "next/link";
import PageIntro from "@/components/PageIntro";
import PasswordResetForm from "@/components/PasswordResetForm";
import { accountLink } from "@/lib/guest-paths";
import { recoveryChannels } from "@/lib/otp-delivery";

export const metadata = { title: "Forgot Password", robots: { index: false } };

export default async function ForgotPasswordPage({ searchParams }) {
  const { next } = await searchParams;
  const channels = recoveryChannels();
  const loginHref = accountLink("/login", next);
  return <>
    <PageIntro title="Reset your password">Get a one-time code at your verified email address or mobile number.</PageIntro>
    <section className="section"><div className="shell panel guest-auth form-stack">
      <PasswordResetForm channels={channels} loginHref={loginHref} />
      <Link className="text-link" href={loginHref}>Back to sign-in</Link>
    </div></section>
  </>;
}
