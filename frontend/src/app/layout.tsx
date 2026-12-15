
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
  title: "Dial2AI — Intelligence Without Barriers",

  description:
    "No Internet. No Smartphone. No App. Just a Phone Call. Dial2AI is a multilingual AI voice assistant designed to make artificial intelligence accessible through ordinary telephone calls.",

  applicationName: "Dial2AI",

  keywords: [
    "Dial2AI",
    "Artificial Intelligence",
    "Voice Assistant",
    "Multilingual AI",
    "Telephone AI",
    "Digital Accessibility",
    "Hindi AI",
    "Voice Intelligence",
    "Student Innovation",
  ],

  authors: [
    {
      name: "Team Dial2AI",
    },
  ],

  creator: "Team Dial2AI",

  robots: {
    index: true,
    follow: true,
  },

  openGraph: {
    title: "Dial2AI — Intelligence Without Barriers",

    description:
      "Making artificial intelligence accessible to everyone through ordinary telephone calls.",

    siteName: "Dial2AI",

    type: "website",

    locale: "en_IN",
  },
};

export default function RootLayout({
  children,
}: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
      </body>
    </html>
  );
}
