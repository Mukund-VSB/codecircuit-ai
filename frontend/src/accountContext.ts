import { createContext, useContext } from 'react'
export type Account = { id: string; username: string; role: string }
export const AccountContext = createContext<{user: Account; logout: () => void} | null>(null)
export const StorageScopeContext = createContext('')
export function useStorageScope() { return useContext(StorageScopeContext) }
