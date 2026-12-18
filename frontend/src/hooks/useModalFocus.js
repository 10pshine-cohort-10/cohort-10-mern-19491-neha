import { useEffect } from 'react'

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

function getFocusable(container) {
  return Array.from(container.querySelectorAll(FOCUSABLE)).filter(
    (el) => el.getClientRects().length > 0,
  )
}

// Keeps keyboard focus inside an open dialog.
// - The app behind it (#root) is made inert, so it cannot be clicked or focused.
//   The dialog must be rendered outside #root (e.g. with createPortal).
// - Tab and Shift+Tab wrap around inside the dialog.
// - On open, the element marked data-autofocus (or the first focusable one) gets focus.
// - On close, focus goes back to the element that opened the dialog.
export function useModalFocus(dialogRef) {
  useEffect(() => {
    const dialog = dialogRef.current
    const opener = document.activeElement
    const appRoot = document.getElementById('root')
    const wasInert = appRoot ? appRoot.inert : false
    if (appRoot) {
      appRoot.inert = true
    }

    if (!dialog.contains(document.activeElement)) {
      const start = dialog.querySelector('[data-autofocus]') || getFocusable(dialog)[0]
      start?.focus()
    }

    function handleKeyDown(event) {
      // The editor uses Tab itself inside lists; it marks that with preventDefault.
      if (event.key !== 'Tab' || event.defaultPrevented) {
        return
      }
      const focusable = getFocusable(dialog)
      if (focusable.length === 0) {
        event.preventDefault()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement
      if (!dialog.contains(active)) {
        event.preventDefault()
        first.focus()
      } else if (event.shiftKey && active === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      if (appRoot) {
        appRoot.inert = wasInert
      }
      if (opener && opener.isConnected && typeof opener.focus === 'function') {
        opener.focus()
      }
    }
  }, [dialogRef])
}
