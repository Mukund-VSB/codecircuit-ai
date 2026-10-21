export type Language = 'python' | 'c' | 'cpp' | 'java'

export type ProjectReference = {
  id: string
  name: string
  version: number
}

export type CompilerTransfer = {
  id: string
  language: Language
  code: string
  stdin?: string
  project?: ProjectReference
}

export type AIWriterProps = {
  onOpenCompiler: (language: Language, code: string) => void
}

export type CompilerProps = {
  transfer: CompilerTransfer | null
  onTransferHandled: () => void
}