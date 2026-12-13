import { authHeaders } from './authClient'
import type { Language } from './workspaceTypes'

export type ProjectSummary = {
  id: string
  name: string
  language: Language
  version: number
  created_at: string
  updated_at: string
}

export type ProjectDetail = ProjectSummary & {
  code: string
  stdin: string
}

export type ProjectContent = {
  name: string
  language: Language
  code: string
  stdin: string
}

export class ProjectApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ProjectApiError'
    this.status = status
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isLanguage(value: unknown): value is Language {
  return (
    value === 'python' ||
    value === 'c' ||
    value === 'cpp' ||
    value === 'java'
  )
}

function isDateString(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    Number.isFinite(Date.parse(value))
  )
}

export function isProjectSummary(
  value: unknown,
): value is ProjectSummary {
  return (
    isObject(value) &&
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.name === 'string' &&
    value.name.trim().length > 0 &&
    isLanguage(value.language) &&
    typeof value.version === 'number' &&
    Number.isInteger(value.version) &&
    value.version >= 1 &&
    isDateString(value.created_at) &&
    isDateString(value.updated_at)
  )
}

export function isProjectDetail(
  value: unknown,
): value is ProjectDetail {
  if (!isProjectSummary(value)) {
    return false
  }

  const project = value as unknown as Record<string, unknown>

  return (
    typeof project.code === 'string' &&
    typeof project.stdin === 'string'
  )
}

async function requestJson(
  path: string,
  method = 'GET',
  body?: unknown,
): Promise<unknown> {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 15000)

  try {
    const response = await fetch(path, {
      method,
      cache: 'no-store',
      headers:
        body === undefined
          ? authHeaders()
          : { ...authHeaders(), 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    })

    const data: unknown = await response.json().catch(() => null)

    if (response.status === 401) window.dispatchEvent(new Event('codecircuit-session-expired'))
    if (!response.ok) {
      throw new ProjectApiError(
        isObject(data) && typeof data.detail === 'string'
          ? data.detail
          : `Project request failed with status ${response.status}.`,
        response.status,
      )
    }

    return data
  } catch (error: unknown) {
    if (controller.signal.aborted) {
      throw new Error(
        'The project request timed out. Refresh the project list ' +
        'before retrying a save; it may have completed.',
        { cause: error },
      )
    }

    if (error instanceof TypeError) {
      throw new Error(
        'Could not reach project storage. Check the backend is running.',
        { cause: error },
      )
    }

    throw error
  } finally {
    window.clearTimeout(timeout)
  }
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const data = await requestJson('/api/projects')

  if (!Array.isArray(data) || !data.every(isProjectSummary)) {
    throw new Error('The backend returned an invalid project list.')
  }

  return data
}

export async function getProject(id: string): Promise<ProjectDetail> {
  const data = await requestJson(
    `/api/projects/${encodeURIComponent(id)}`,
  )

  if (!isProjectDetail(data) || data.id !== id) {
    throw new Error('The backend returned an invalid project.')
  }

  return data
}

export async function createProject(
  content: ProjectContent,
): Promise<ProjectDetail> {
  const data = await requestJson('/api/projects', 'POST', content)

  if (!isProjectDetail(data)) {
    throw new Error('The backend returned an invalid saved project.')
  }

  return data
}

export async function updateProject(
  id: string,
  content: ProjectContent,
  expectedVersion: number,
): Promise<ProjectDetail> {
  const data = await requestJson(
    `/api/projects/${encodeURIComponent(id)}`,
    'PUT',
    {
      ...content,
      expected_version: expectedVersion,
    },
  )

  if (!isProjectDetail(data) || data.id !== id) {
    throw new Error('The backend returned an invalid updated project.')
  }

  return data
}