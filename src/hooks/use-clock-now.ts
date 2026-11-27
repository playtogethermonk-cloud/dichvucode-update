"use client"

import { useSyncExternalStore } from "react"

// Shared clock: stable snapshots for React renders and SSR hydration.
// Date.now() is read only in the subscription callback, never during render.
let snapshot = 0
let tickTimer: ReturnType<typeof setInterval> | null = null
const listeners = new Set<() => void>()

function tick(): void {
  snapshot = Date.now()
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!tickTimer) {
    tickTimer = setInterval(tick, 1_000)
    queueMicrotask(tick)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && tickTimer) {
      clearInterval(tickTimer)
      tickTimer = null
      snapshot = 0
    }
  }
}

function getSnapshot(): number { return snapshot }
function getServerSnapshot(): number { return 0 }

export function useClockNow(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
