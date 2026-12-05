import RoomList from "@/components/RoomList";
import PageIntro from "@/components/PageIntro";

export const metadata = { title: "Rooms" };
export const dynamic = "force-dynamic";

export default function RoomsPage() {
  return <>
    <PageIntro label="Stay in Basti" title="Our rooms">Choose an AC or Non-AC room and check availability for your travel dates.</PageIntro>
    <section className="section"><div className="shell"><RoomList heading="h2" /></div></section>
  </>;
}
