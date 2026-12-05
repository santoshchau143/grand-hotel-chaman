import Link from "next/link";
import { redirect } from "next/navigation";
import GuestForm from "./GuestForm";
import PageIntro from "./PageIntro";
import { currentGuest } from "@/lib/guests";
import { accountDestination, accountLink } from "@/lib/guest-paths";

export default async function GuestAccountPage({ next, register = false, phoneChanged = false }) {
  const destination = accountDestination(next);
  if (await currentGuest()) redirect(destination);

  return <>
    <PageIntro title={register ? "Create a guest account" : "Guest sign-in"}>
      {register ? "Create an account to book a room and see your booking history." : "Sign in to book a room or view your reservations."}
    </PageIntro>
    <section className="section"><div className="shell panel guest-auth form-stack">
      {phoneChanged && <p className="notice" role="status">Sign in with your new verified mobile number to continue.</p>}
      <GuestForm register={register} destination={destination} />
      {!register && <Link className="text-link" href={accountLink("/forgot-password", destination)}>Forgot password?</Link>}
      {register
        ? <p>Already have an account? <Link className="text-link" href={accountLink("/login", destination)}>Sign in</Link></p>
        : <p>New here? <Link className="text-link" href={accountLink("/register", destination)}>Create an account</Link></p>}
    </div></section>
  </>;
}
