import { createContext, useContext } from 'react'
import type { Dispatch, SetStateAction } from 'react'

export type SiteTheme = 'midnight' | 'forest' | 'daylight'
export type EditorPreferences = {
  siteTheme: SiteTheme
  editorTheme: 'auto' | 'vs-dark' | 'vs' | 'hc-black'
  fontSize: number
  tabSize: 2 | 4 | 8
  wordWrap: boolean
  minimap: boolean
  lineNumbers: boolean
}

export const defaultPreferences: EditorPreferences = {
  siteTheme: 'midnight',
  editorTheme: 'auto',
  fontSize: 14,
  tabSize: 4,
  wordWrap: false,
  minimap: false,
  lineNumbers: true,
}

export function isPreferences(value: unknown): value is EditorPreferences {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Record<string, unknown>
  return (
    ['midnight', 'forest', 'daylight'].includes(String(item.siteTheme)) &&
    ['auto', 'vs-dark', 'vs', 'hc-black'].includes(String(item.editorTheme)) &&
    typeof item.fontSize === 'number' && Number.isInteger(item.fontSize) &&
    item.fontSize >= 12 && item.fontSize <= 24 &&
    (item.tabSize === 2 || item.tabSize === 4 || item.tabSize === 8) &&
    typeof item.wordWrap === 'boolean' &&
    typeof item.minimap === 'boolean' &&
    typeof item.lineNumbers === 'boolean'
  )
}

type PreferencesContextValue = {
  preferences: EditorPreferences
  setPreferences: Dispatch<SetStateAction<EditorPreferences>>
  storageError: string
}

export const PreferencesContext = createContext<PreferencesContextValue | null>(null)

export function usePreferences() {
  const value = useContext(PreferencesContext)
  if (!value) throw new Error('Preferences provider is missing.')
  return value
}
