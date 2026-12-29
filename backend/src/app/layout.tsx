import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "KARSAVENA",
  description:
    "KARSAVENA — AI-Powered Creative Evolution & Innovation Platform. Every Idea Has a Flow.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
