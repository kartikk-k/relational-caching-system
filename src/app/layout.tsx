import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Relational Cache — How It Works",
  description:
    "An interactive demo of relational cache invalidation with Redis. See how cache keys relate, cascade-invalidate, and stay consistent.",
  openGraph: {
    title: "Relational Cache — How It Works",
    description:
      "An interactive demo of relational cache invalidation with Redis. See how cache keys relate, cascade-invalidate, and stay consistent.",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Relational Cache" }],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Relational Cache — How It Works",
    description:
      "An interactive demo of relational cache invalidation with Redis. See how cache keys relate, cascade-invalidate, and stay consistent.",
    images: ["/og.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        {children}
      </body>
    </html>
  );
}
