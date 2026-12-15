import type { ReactNode } from 'react'
import { usePersistentState } from './usePersistentState'

import { ThemeContext } from './workbenchTheme'
import type { Mode } from './workbenchTheme'
export default function Workbench({ name, children }: { name: string; children: ReactNode }) {
  const [mode, setMode] = usePersistentState<Mode>(`codecircuit.surface.${name}.v1`, 'dark', (value): value is Mode => value === 'dark' || value === 'light')
  return <ThemeContext.Provider value={{ mode, setMode }}><section className="workbench" data-surface={mode}>
    <div className="surface-toolbar"><span>{name} workspace</span><div role="group" aria-label={`${name} appearance`}>
      <button type="button" aria-pressed={mode === 'dark'} onClick={() => setMode('dark')}>Dark</button>
      <button type="button" aria-pressed={mode === 'light'} onClick={() => setMode('light')}>Light</button>
    </div></div>{children}</section></ThemeContext.Provider>
}
