export const cameraAspect = 16 / 9

// Match the live preview's centered object-fit: cover, even when the browser
// returns a portrait or 4:3 stream despite the requested constraints.
export function viewfinderRect(width: number, height: number) {
  const w = Math.min(width, height * cameraAspect)
  const h = w / cameraAspect
  return { x:(width - w) / 2, y:(height - h) / 2, w, h }
}

// Mobile browsers may require fullscreen before locking orientation. The
// viewfinder stays usable when either API is absent or permission is denied.
export async function requestLandscape() {
  const orientation = screen.orientation as ScreenOrientation & {
    lock?: (mode: 'landscape') => Promise<void>
  }
  if (!navigator.maxTouchPoints || !orientation?.lock) return
  const root = document.documentElement
  let entered = false
  // Mount the dialog after fullscreen finishes, otherwise the browser can
  // promote the underlying page above the dialog in its top layer.
  if (document.fullscreenEnabled && !document.fullscreenElement) {
    try {
      await root.requestFullscreen({ navigationUI:'hide' })
      entered = true
    } catch { /* Installed apps may support locking without fullscreen. */ }
  }
  // Some browsers wait for a physical rotation. Don't block the live camera.
  let requested = true
  try {
    void orientation.lock('landscape').catch(() => { requested = false })
  } catch { requested = false }
  return () => {
    if (requested) {
      // Unlock also cancels a pending request if the shutter was faster.
      try { orientation.unlock() } catch { /* The document may already be hidden. */ }
    }
    if (entered && document.fullscreenElement === root) {
      void document.exitFullscreen().catch(() => {})
    }
  }
}
