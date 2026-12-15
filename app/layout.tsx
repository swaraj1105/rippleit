import type React from "react"
import type { Metadata } from "next"
import { Syne, Figtree } from "next/font/google"
import { Analytics } from "@vercel/analytics/next"
import GhostAuth from "@/components/GhostAuth" // <--- 1. IMPORT THIS
import "./globals.css"

// Ripple fonts (free, self-hosted by next/font), exposed as CSS variables.
const syne = Syne({ subsets: ["latin"], weight: ["700", "800"], variable: "--font-syne", display: "swap" })
const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree", display: "swap" })

export const metadata: Metadata = {
  title: "GhostDrop | Leave No Trace",
  description: "Zero-knowledge, peer-to-peer file transfer. No accounts, no logs, no trace.",
  generator: "v0.app",
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className={`${syne.variable} ${figtree.variable}`} suppressHydrationWarning>
      <body 
        className={`font-sans antialiased`}
        suppressHydrationWarning={true}
      >
        <GhostAuth /> {/* <--- 2. ADD THIS (The invisible bouncer) */}
        {children}
        <Analytics />
      </body>
    </html>
  );
}
