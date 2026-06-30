import type { KeyboardEvent } from 'react'

/**
 * Keyboard handler that mirrors a click for non-button elements made
 * interactive with role="button". Activates on Enter or Space.
 */
export function onActivateKey(handler: () => void) {
  return (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      handler()
    }
  }
}
