import { lazy, Suspense } from 'react'
import type { EditorProps } from '@monaco-editor/react'
import { usePreferences } from './preferences'

const LocalMonacoEditor = lazy(() => import('./LocalMonacoEditor'))

export default function CodeEditor(props: EditorProps) {
  const { preferences } = usePreferences()
  const theme = preferences.editorTheme === 'auto'
    ? preferences.siteTheme === 'daylight' ? 'vs' : 'vs-dark'
    : preferences.editorTheme

  return (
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
          wordWrap: preferences.wordWrap ? 'on' : 'off',
          minimap: { enabled: preferences.minimap },
          lineNumbers: preferences.lineNumbers ? 'on' : 'off',
        }}
      />
    </Suspense>
  )
}
