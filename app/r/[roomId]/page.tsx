import type { Metadata } from "next"
import { AppShell } from "@/components/AppShell"
import { RoomScreen } from "@/components/RoomScreen"

// Room links are private: keep them out of search engines.
export const metadata: Metadata = { title: "Room | RippleIt", robots: { index: false, follow: false } }

export default async function RoomPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params
  return (
    <AppShell>
      <RoomScreen roomId={roomId} />
    </AppShell>
  )
}
