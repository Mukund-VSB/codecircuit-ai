import type { ProjectContent, ProjectDetail } from './projectApi'

type ProjectFile = {
  format: 'codecircuit-project'
  format_version: 1
  exported_at: string
  project: ProjectContent
}

const MAX_FILE_BYTES = 1024 * 1024

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isProjectContent(value: unknown): value is ProjectContent {
  return (
    isObject(value) &&
    typeof value.name === 'string' &&
    value.name.trim().length > 0 &&
    value.name.length <= 100 &&
    (
      value.language === 'python' ||
      value.language === 'c' ||
      value.language === 'cpp' ||
      value.language === 'java'
    ) &&
    typeof value.code === 'string' &&
    value.code.length <= 20000 &&
    typeof value.stdin === 'string' &&
    value.stdin.length <= 10000
  )
}

export function exportProject(project: ProjectDetail): void {
  const contents: ProjectFile = {
    format: 'codecircuit-project',
    format_version: 1,
    exported_at: new Date().toISOString(),
    project: {
      name: project.name,
      language: project.language,
      code: project.code,
      stdin: project.stdin,
    },
  }

  const blob = new Blob(
    [JSON.stringify(contents, null, 2)],
    { type: 'application/json;charset=utf-8' },
  )

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  const safeName = project.name
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'project'

  link.href = url
  link.download = `${safeName}.codecircuit.json`
  link.style.display = 'none'

  try {
    document.body.appendChild(link)
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

export async function readProjectFile(
  file: File,
): Promise<ProjectContent> {
  if (file.size === 0) {
    throw new Error('The selected file is empty.')
  }

  if (file.size > MAX_FILE_BYTES) {
    throw new Error('Project files must be smaller than or equal to 1 MB.')
  }

  let text: string

  try {
    text = await file.text()
  } catch {
    throw new Error('Could not read the selected file.')
  }

  let data: unknown

  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('The selected file is not valid JSON.')
  }

  if (
    !isObject(data) ||
    data.format !== 'codecircuit-project' ||
    data.format_version !== 1
  ) {
    throw new Error(
      'This is not a supported CodeCircuit.AI project export.',
    )
  }

  if (!isProjectContent(data.project)) {
    throw new Error(
      'The project contains invalid fields or exceeds the supported limits.',
    )
  }

  return {
    name: data.project.name.trim(),
    language: data.project.language,
    code: data.project.code,
    stdin: data.project.stdin,
  }
}