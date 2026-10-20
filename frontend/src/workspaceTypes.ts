export type Language = 'python' | 'c' | 'cpp' | 'java'

export type CompilerTransfer = {
  id: string
  language: Language
  code: string
}

export type AIWriterProps = {
  onOpenCompiler: (language: Language, code: string) => void
}

export type CompilerProps = {
  transfer: CompilerTransfer | null
  onTransferHandled: () => void
}