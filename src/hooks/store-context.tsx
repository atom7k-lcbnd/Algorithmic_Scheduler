import type { ReactNode } from 'react'
import { useCreateStore } from './useStore'
import { StoreContext } from './_store-context-def'

export function StoreProvider({ children }: { children: ReactNode }) {
  const store = useCreateStore()
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
}
