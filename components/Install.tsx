'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { basePath } from '../lib/site'

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>
}

let pending: InstallPrompt | null = null
let installed = false
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function updatePrompt(prompt: InstallPrompt | null) {
  pending = prompt
  listeners.forEach((listener) => listener())
}

function status() {
  return installed || window.matchMedia('(display-mode: standalone)').matches
    ? 'installed'
    : pending
      ? 'available'
      : 'menu'
}

// The browser can offer installation well before the student opens Settings.
export function RegisterWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return

    const offer = (event: Event) => {
      event.preventDefault()
      updatePrompt(event as InstallPrompt)
    }
    const onInstalled = () => {
      installed = true
      updatePrompt(null)
    }
    window.addEventListener('beforeinstallprompt', offer)
    window.addEventListener('appinstalled', onInstalled)
    navigator.serviceWorker
      .register(`${basePath}/sw.js`, { scope: `${basePath}/` })
      .catch(() => {
        console.warn('Course Canary could not enable offline access.')
      })
    return () => {
      window.removeEventListener('beforeinstallprompt', offer)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])
  return null
}

export default function Install() {
  const state = useSyncExternalStore(subscribe, status, () => 'menu')
  if (state === 'installed') return <p className="muted">Course Canary is installed on this device.</p>
  if (state === 'available') {
    return (
      <button
        type="button"
        className="secondary"
        onClick={() => {
          const prompt = pending
          updatePrompt(null)
          void prompt?.prompt().catch(() => {
            // A prompt can only be used once. Keep the browser menu instructions visible.
          })
        }}
      >
        Install Course Canary
      </button>
    )
  }
  return (
    <p className="muted">
      In your browser menu, choose Install app if available. On iPhone or iPad, open Safari and tap Share
      → Add to Home Screen.
    </p>
  )
}
