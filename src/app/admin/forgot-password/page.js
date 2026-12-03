import Link from "next/link";
import Brand from "@/components/Brand";
import PasswordResetForm from "@/components/PasswordResetForm";
import { recoveryChannels } from "@/lib/otp-delivery";

export const metadata = { title: "Reset Staff Password", robots: { index: false } };
export const dynamic = "force-dynamic";

export default function StaffForgotPasswordPage() {
  const channels = recoveryChannels();
  return <main className="login-layout">
    <div className="login-content">
      <Brand />
      <h1>Reset staff password</h1>
      <div className="panel form-stack">
        <PasswordResetForm channels={channels} loginHref="/admin/login" staff />
        {!channels.email && !channels.sms && <p className="muted">Use a backup code you saved under Staff account.</p>}
        <Link className="text-link" href="/admin/login">Back to staff sign-in</Link>
      </div>
    </div>
  </main>;
}
