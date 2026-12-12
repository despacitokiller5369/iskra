import type { Metadata } from "next";
import mk from "@/i18n/mk.json";
import "./globals.css";

export const metadata: Metadata = {
  title: mk.meta.title,
  description: mk.meta.description,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="mk"><body>{children}</body></html>;
}
