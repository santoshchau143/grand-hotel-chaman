import Link from "next/link";
import PageIntro from "@/components/PageIntro";
import PasswordResetForm from "@/components/PasswordResetForm";
import { accountLink } from "@/lib/guest-paths";
import { recoveryChannels } from "@/lib/otp-delivery";

export const metadata = { title: "Forgot Password", robots: { index: false } };

export default async function ForgotPasswordPage({ searchParams }) {
  const { next } = await searchParams;
  const { sms } = recoveryChannels();
  const loginHref = accountLink("/login", next);
  return <>
    <PageIntro title="Reset your password">Get a one-time code by SMS on your verified mobile number.</PageIntro>
    <section className="section"><div className="shell panel guest-auth form-stack">
      <PasswordResetForm channels={{ sms }} loginHref={loginHref} />
      <Link className="text-link" href={loginHref}>Back to sign-in</Link>
    </div></section>
  </>;
}
