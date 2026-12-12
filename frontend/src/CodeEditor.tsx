import { lazy, Suspense } from 'react'
import type { EditorProps } from '@monaco-editor/react'

const LocalMonacoEditor = lazy(() => import('./LocalMonacoEditor'))

export default function CodeEditor(props: EditorProps) {
  return (
    <Suspense fallback={
      <div role="status" style={{ minHeight: 160, padding: 20 }}>
        Loading local code editor…
      </div>
    }>
      <LocalMonacoEditor {...props} />
    </Suspense>
  )
}
