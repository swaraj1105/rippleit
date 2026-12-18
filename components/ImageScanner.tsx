"use client"

import { motion, useReducedMotion } from "framer-motion"

/** A coral line sweeping down an image while it is being read. Static band under reduced motion. */
export function ImageScanner({ isScanning }: { isScanning: boolean }) {
  const reduce = useReducedMotion()
  if (!isScanning) return null
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-[inherit]">
      {reduce ? (
        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 bg-ripple-coral" />
      ) : (
        <motion.div
          initial={{ top: "-5%" }}
          animate={{ top: "105%" }}
          transition={{ duration: 2, ease: "linear", repeat: Infinity, repeatDelay: 0.4 }}
          className="absolute inset-x-0 h-1 bg-ripple-coral"
        />
      )}
    </div>
  )
}
