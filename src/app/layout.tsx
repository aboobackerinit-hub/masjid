import type { Metadata, Viewport } from "next";
import { DM_Sans, Plus_Jakarta_Sans } from "next/font/google";
import { PwaRegister } from "@/components/pwa-register";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { UsthadChatbot } from "@/components/usthad-chatbot";
import { getOfficialWhatsappNumber } from "@/lib/courses";
import "./globals.css";

const bodyFont = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans", display: "swap" });
const displayFont = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-plus-jakarta", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Masjid Academy — Learn with purpose", template: "%s | Masjid Academy" },
  description: "A thoughtful online academy for learning, teaching, and growing together.",
  applicationName: "Masjid Academy",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/icon.svg", apple: "/icons/icon.svg" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b5135",
  colorScheme: "light",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const officialWhatsapp = await getOfficialWhatsappNumber();

  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${bodyFont.variable} ${displayFont.variable}`}>
      <body>
        <PwaRegister />
        <SiteHeader whatsappNumber={officialWhatsapp} />
        <main>{children}</main>
        <SiteFooter whatsappNumber={officialWhatsapp} />
        <UsthadChatbot whatsappNumber={officialWhatsapp} />
      </body>
    </html>
  );
}
