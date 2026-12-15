import { createContext, useContext } from 'react'
export type Mode = 'dark' | 'light'
export const ThemeContext = createContext<{ mode: Mode; setMode: (mode: Mode) => void } | null>(null)
export function useWorkbenchTheme() { return useContext(ThemeContext) }
