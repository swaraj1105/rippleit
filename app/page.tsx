import Link from "next/link"
import { Github } from "lucide-react"
import { Ripples } from "@/components/Ripples"
import { RippleMark } from "@/components/RippleMark"

// ============================================================
// GHOSTDROP LANDING PAGE (Ripple design)
// Links go to the same dashboard routes as before.
// ============================================================

const APP = "/dashboard/ghost"

const pill =
  "inline-flex h-14 items-center justify-center whitespace-nowrap rounded-pill px-7 font-body text-base font-bold text-ripple-ink transition-colors"

const steps = [
  { title: "Pick your files", text: "A room opens and the ripples start." },
  { title: "Share the code", text: "Say it out loud, or let them scan." },
  { title: "They connect", text: "Files travel directly. When you leave, the ripples stop." },
]

export default function LandingPage() {
  return (
    <div className="ripple-scope min-h-screen overflow-x-clip bg-ripple-mint font-body text-ripple-ink">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-pill focus:bg-ripple-mint-soft focus:px-4 focus:py-2 focus:font-bold"
      >
        Skip to content
      </a>

      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 pt-6 min-[400px]:px-6 md:pt-8">
        <Link href="/" className="flex min-w-0 items-center gap-2.5 rounded-pill min-[400px]:gap-3" aria-label="GhostDrop home">
          <RippleMark className="h-9 w-9 shrink-0 min-[400px]:h-10 min-[400px]:w-10 md:h-12 md:w-12" />
          <span className="hidden font-display text-base font-extrabold min-[360px]:inline min-[360px]:text-lg min-[400px]:text-xl md:text-2xl">GhostDrop</span>
        </Link>
        <Link href={APP} className={`${pill} h-11 shrink-0 bg-ripple-coral px-4 text-sm min-[360px]:px-5 hover:brightness-95 md:h-12 md:px-6 md:text-base`}>
          Open<span className="hidden min-[400px]:inline">&nbsp;the</span>&nbsp;app
        </Link>
      </header>

      <main id="main" className="mx-auto max-w-6xl px-6 pb-16">
        {/* Hero */}
        <section className="grid items-center gap-10 py-12 md:grid-cols-2 md:gap-8 md:py-16 lg:grid-cols-[1.3fr_1fr] lg:py-20">
          <div>
            <h1 className="font-display text-[2.1rem] font-extrabold min-[360px]:text-[2.5rem] leading-[1.08] [text-wrap:balance] sm:text-5xl lg:text-6xl xl:text-[4rem]">
              Send it. Let it ripple out.
            </h1>
            <p className="mt-6 max-w-md text-lg leading-relaxed md:text-xl">
              Share files from your device to theirs with a six-digit code. Nothing is uploaded, nothing is stored, no sign-up.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href={`${APP}?action=broadcast`} className={`${pill} bg-ripple-coral hover:brightness-95`}>
                Send files
              </Link>
              <Link href={`${APP}?action=receive`} className={`${pill} border-2 border-ripple-teal hover:bg-ripple-mint-deep/60`}>
                I have a code
              </Link>
            </div>
          </div>

          {/* Example code: decorative, so screen readers skip it */}
          <div aria-hidden="true" className="mx-auto w-full max-w-sm p-[7%] md:max-w-md">
            <div className="[container-type:inline-size]">
              <Ripples state="waiting">
                <span className="font-display text-[10.5cqw] font-extrabold leading-[1.1]">
                  482
                  <br />
                  917
                </span>
              </Ripples>
            </div>
          </div>
        </section>

        {/* Three steps */}
        <section aria-labelledby="how-heading" className="pb-10 md:pb-14">
          <h2 id="how-heading" className="sr-only">
            How it works
          </h2>
          <ol className="grid gap-8 md:grid-cols-3">
            {steps.map((step, i) => (
              <li key={step.title} className="flex items-start gap-4">
                <span
                  aria-hidden="true"
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-ripple-teal font-display text-xl font-extrabold text-white"
                >
                  {i + 1}
                </span>
                <div>
                  <h3 className="font-display text-lg font-extrabold">{step.title}</h3>
                  <p className="mt-1 text-base leading-relaxed">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Secret message banner */}
        <section className="flex flex-col gap-5 rounded-panel border-2 border-ripple-teal px-6 py-6 md:flex-row md:items-center md:justify-between md:px-8">
          <p className="max-w-xl text-base leading-relaxed md:text-lg">
            <strong className="font-bold">Need to pass a secret instead?</strong> Hide a short message inside an ordinary photo.
          </p>
          <Link
            href={`${APP}?tab=hide`}
            className={`${pill} h-12 self-start border-2 border-ripple-teal hover:bg-ripple-mint-deep/60 md:self-auto`}
          >
            Hide a message
          </Link>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 pb-10 text-sm">
        <p>Files travel straight between the two devices.</p>
        <a
          href="https://github.com/swaraj1105/ghost-drop"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-pill py-2 font-bold underline-offset-4 hover:underline"
        >
          <Github className="h-4 w-4" aria-hidden="true" /> See the code on GitHub
        </a>
      </footer>
    </div>
  )
}
