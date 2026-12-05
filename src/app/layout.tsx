import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "HookShield AI — Deepfake & Scam Hook Protection for Everyone",
  description:
    "Spot AI-generated deepfake video calls, cloned voices, and scam panic hooks before money moves. Includes 2-Level Automated Cybercrime Complaint Assistant.",
  manifest: "/manifest.webmanifest",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 selection:bg-amber-200 selection:text-slate-950">
        {children}
      </body>
    </html>
  );
}
