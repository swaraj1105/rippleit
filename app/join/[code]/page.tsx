import { redirect } from "next/navigation"

type JoinPageProps = {
  params: Promise<{ code: string }>
}

/**
 * Share-link entry point: /join/482917 opens the Receive screen with the code already filled in.
 * Anything that is not exactly six digits just opens the Receive screen empty.
 */
export default async function JoinPage({ params }: JoinPageProps) {
  const { code } = await params
  const clean = /^\d{6}$/.test(code) ? code : ""
  redirect(`/dashboard/ghost?action=receive${clean ? `&code=${clean}` : ""}`)
}
