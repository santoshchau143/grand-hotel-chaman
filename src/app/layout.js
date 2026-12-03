import "./globals.css";

export const metadata = {
  title: { default: "The Grand Hotel Chaman | Basti, Uttar Pradesh", template: "%s | The Grand Hotel Chaman" },
  description: "Book an AC or Non-AC room at The Grand Hotel Chaman in Basti, Uttar Pradesh. Explore our restaurant and event facilities.",
  icons: { icon: { url: "/images/hotel-brand.jpg", type: "image/jpeg" } },
};

export default function RootLayout({ children }) {
  return <html lang="en-IN" data-scroll-behavior="smooth"><body>{children}</body></html>;
}
