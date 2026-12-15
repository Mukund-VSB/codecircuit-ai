import { lazy, Suspense, useState } from 'react'
import type { EditorProps } from '@monaco-editor/react'
import { useWorkbenchTheme } from './workbenchTheme'
import { usePreferences } from './preferences'

const LocalMonacoEditor = lazy(() => import('./LocalMonacoEditor'))

export default function CodeEditor(props: EditorProps) {
  const { preferences } = usePreferences()
  const surface = useWorkbenchTheme()
  const [wrapOverride, setWrap] = useState<boolean | null>(null)
  const wrap = wrapOverride ?? preferences.wordWrap
  const theme = surface ? surface.mode === 'light' ? 'codecircuit-white' : 'codecircuit-black' : preferences.editorTheme === 'auto'
    ? preferences.siteTheme === 'daylight' ? 'vs' : 'vs-dark'
    : preferences.editorTheme

  return (
    <div className="code-surface">
      <div className="editor-toolbar"><span>{props.options?.ariaLabel ?? 'Source code'}</span><label><input type="checkbox" checked={wrap} onChange={event => setWrap(event.target.checked)} /> Wrap lines</label></div>
    <Suspense fallback={
      <div role="status" style={{ minHeight: 160, padding: 20 }}>
        Loading local code editor…
      </div>
    }>
      <LocalMonacoEditor
        {...props}
        theme={theme}
        options={{
          ...props.options,
          fontSize: preferences.fontSize,
          tabSize: preferences.tabSize,
          wordWrap: wrap ? 'on' : 'off',
          scrollbar: { horizontal: 'auto', vertical: 'auto', horizontalScrollbarSize: 12, verticalScrollbarSize: 12 },
          mouseWheelScrollSensitivity: 1,
          padding: { top: 16, bottom: 16 },
          minimap: { enabled: preferences.minimap },
          lineNumbers: preferences.lineNumbers ? 'on' : 'off',
        }}
      />
    </Suspense>
    </div>
  )
}
