import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RepoLens AI | Repository Intelligence & Engineering Analysis Platform",
  description:
    "Explore repository architecture, understand dependencies, discover contributors, investigate commits and bugs, and audit pull requests with Gemini-powered, source-grounded analysis.",
  icons: { icon: "/icon.svg" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="dark">
      <body>{children}</body>
    </html>
  );
}
