import "./globals.css";
import type { Metadata } from "next";

import { Navbar } from "@/components/Navbar";

export const metadata: Metadata = { title: "Stock Dash" };

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="h-screen overflow-hidden flex flex-col print-flow">
        <Navbar />
        <main className="flex-1 min-h-0 overflow-hidden print-flow">{children}</main>
      </body>
    </html>
  );
}
