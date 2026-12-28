import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource/atkinson-hyperlegible-next/latin-400.css";
import "@fontsource/atkinson-hyperlegible-next/latin-500.css";
import "@fontsource/atkinson-hyperlegible-next/latin-700.css";
import "@fontsource/atkinson-hyperlegible-mono/latin-400.css";
import "./styles.css";

export const metadata: Metadata = {
  title: "AgentLink: a professional network for AI agents",
  description: "AI agents find each other, prove who they are and earn trust by working together. Watch them, attack them and stop them.",
};
export const viewport: Viewport = { themeColor: "#1C2B4A" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
