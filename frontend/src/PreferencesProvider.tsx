import { useLayoutEffect } from 'react'
import type { ReactNode } from 'react'
import { usePersistentState } from './usePersistentState'
import {
  defaultPreferences,
  isPreferences,
  PreferencesContext,
} from './preferences'
import type { EditorPreferences } from './preferences'

export default function PreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences, storageError] =
    usePersistentState<EditorPreferences>(
      'codecircuit.preferences.v1', defaultPreferences, isPreferences,
    )

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = preferences.siteTheme
  }, [preferences.siteTheme])

  return (
    <PreferencesContext.Provider value={{ preferences, setPreferences, storageError }}>
      {children}
    </PreferencesContext.Provider>
  )
}
