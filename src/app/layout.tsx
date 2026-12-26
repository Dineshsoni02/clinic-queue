import "@fontsource-variable/atkinson-hyperlegible-next";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { getClinic } from "#server/clinic.ts";
import "./globals.css";

/** Nothing here can be prepared at build time: every page shows the current state of the day. */
export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  const { name } = getClinic();
  return {
    title: { default: name, template: `%s · ${name}` },
    robots: { index: false, follow: false },
  };
}

export const viewport: Viewport = { themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
