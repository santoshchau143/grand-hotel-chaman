import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { currentGuest } from "@/lib/guests";

export default async function HotelLayout({ children }) {
  const guest = await currentGuest();
  return <>
    <Navbar guestName={guest?.name} />
    <main id="main-content">{children}</main>
    <Footer showStaffSignIn={!guest} />
  </>;
}
