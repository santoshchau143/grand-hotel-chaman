import { redirect } from "next/navigation";
import SignInPhoneForm from "@/components/SignInPhoneForm";
import RecoveryForm from "@/components/RecoveryForm";
import RecoveryCodes from "@/components/RecoveryCodes";
import { adminSession } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { recoveryChannels } from "@/lib/otp-delivery";
import Admin from "@/models/Admin";

export const metadata = { title: "Staff Account" };

export default async function StaffAccountPage() {
  const id = await adminSession();
  if (!id) redirect("/admin/login");
  await connectDB();
  const account = await Admin.findById(id).select("email phone recoveryPhone").lean();
  if (!account) return <p className="panel">This staff account is unavailable.</p>;

  return <>
    <h1>Staff account</h1>
    <div className="form-stack staff-account">
      <section className="panel form-stack">
        <h2>Sign-in number</h2>
        <p>You can sign in with this number or {account.email}.</p>
        <SignInPhoneForm initialPhone={account.phone} endpoint="/api/admin/sign-in-phone" />
      </section>
      <section className="panel form-stack">
        <h2>Password recovery</h2>
        {account.recoveryPhone
          ? <p className="notice success">Mobile number ending in {account.recoveryPhone.slice(-4)} is verified for recovery.</p>
          : recoveryChannels().sms
            ? <RecoveryForm initialPhone={account.phone} endpoint="/api/admin/recovery-phone" backHref={null} />
            : <p className="notice">SMS verification is currently unavailable.</p>}
        <RecoveryCodes endpoint="/api/admin/recovery-codes" />
      </section>
    </div>
  </>;
}
