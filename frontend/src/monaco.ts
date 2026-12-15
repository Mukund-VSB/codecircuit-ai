import { loader } from '@monaco-editor/react'
import * as monaco from 'monaco-editor/editor/editor.api.js'

import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker'

import 'monaco-editor/editor/browser/coreCommands.js'
import 'monaco-editor/editor/contrib/find/browser/findController.js'

import {
  conf as pythonConfiguration,
  language as pythonLanguage,
} from 'monaco-editor/languages/definitions/python/python.js'

import {
  conf as cppConfiguration,
  language as cppLanguage,
} from 'monaco-editor/languages/definitions/cpp/cpp.js'

import {
  conf as javaConfiguration,
  language as javaLanguage,
} from 'monaco-editor/languages/definitions/java/java.js'

self.MonacoEnvironment = {
  getWorker() {
    return new EditorWorker()
  },
}

monaco.languages.register({
  id: 'python',
  extensions: ['.py'],
  aliases: ['Python'],
})

monaco.languages.setLanguageConfiguration(
  'python',
  pythonConfiguration,
)

monaco.languages.setMonarchTokensProvider(
  'python',
  pythonLanguage,
)

monaco.languages.register({
  id: 'c',
  extensions: ['.c', '.h'],
  aliases: ['C'],
})

monaco.languages.setLanguageConfiguration(
  'c',
  cppConfiguration,
)

monaco.languages.setMonarchTokensProvider(
  'c',
  cppLanguage,
)

monaco.languages.register({
  id: 'cpp',
  extensions: ['.cpp', '.hpp', '.cc', '.cxx'],
  aliases: ['C++'],
})

monaco.languages.setLanguageConfiguration(
  'cpp',
  cppConfiguration,
)

monaco.languages.setMonarchTokensProvider(
  'cpp',
  cppLanguage,
)

monaco.languages.register({
  id: 'java',
  extensions: ['.java'],
  aliases: ['Java'],
})

monaco.languages.setLanguageConfiguration(
  'java',
  javaConfiguration,
)

monaco.languages.setMonarchTokensProvider(
  'java',
  javaLanguage,
)

monaco.editor.defineTheme('codecircuit-black', { base: 'vs-dark', inherit: true, rules: [], colors: { 'editor.background': '#000000', 'editorGutter.background': '#000000', 'editor.lineHighlightBackground': '#101010' } })

monaco.editor.defineTheme('codecircuit-white', { base: 'vs', inherit: true, rules: [], colors: { 'editor.background': '#ffffff', 'editorGutter.background': '#ffffff', 'editor.lineHighlightBackground': '#f5f5f5' } })

loader.config({ monaco })