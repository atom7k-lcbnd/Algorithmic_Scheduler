import { useContext } from 'react'
import { StoreContext } from './_store-context-def'
import type { Store } from './useStore'

export function useStore(): Store {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used within a <StoreProvider>')
  return ctx
}
