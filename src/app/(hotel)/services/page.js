import PageIntro from "@/components/PageIntro";
import Services from "@/components/Services";

export const metadata = { title: "Dining & Events" };

export default function ServicesPage() {
  return <>
    <PageIntro label="Dining & events" title="Our services">Visit our restaurant or talk to our team about a family celebration, wedding or conference.</PageIntro>
    <section className="section"><div className="shell"><Services heading="h2" /></div></section>
  </>;
}
