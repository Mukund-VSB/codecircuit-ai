export type Message = { role: 'user' | 'assistant'; content: string; model?: string }
export type ChatSession = { id: string; title: string; messages: Message[]; draft: string }
export type ChatLibrary = { version: 1; activeId: string; sessions: ChatSession[] }
export function isModel(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 128
}
export function isMessages(value: unknown): value is Message[] {
  return Array.isArray(value) && value.length <= 100 && value.length % 2 === 0 &&
    value.every((message, index) => message !== null && typeof message === 'object' &&
      message.role === (index % 2 === 0 ? 'user' : 'assistant') &&
      typeof message.content === 'string' && message.content.trim().length > 0 &&
      message.content.length <= 6000 && (message.model === undefined || isModel(message.model)))
}
export function isDraft(value: unknown): value is string { return typeof value === 'string' && value.length <= 3000 }
export function isChatLibrary(value: unknown): value is ChatLibrary {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  if (item.version !== 1 || typeof item.activeId !== 'string' || !Array.isArray(item.sessions) ||
      item.sessions.length < 1 || item.sessions.length > 20) return false
  const ids = new Set<string>()
  for (const session of item.sessions) {
    if (!session || typeof session !== 'object' || typeof session.id !== 'string' || !session.id ||
        session.id.length > 100 || ids.has(session.id) || typeof session.title !== 'string' ||
        !session.title.trim() || session.title.length > 80 || !isMessages(session.messages) || !isDraft(session.draft)) return false
    ids.add(session.id)
  }
  return ids.has(item.activeId)
}
export function newSession(id: string): ChatSession { return { id, title: 'New conversation', messages: [], draft: '' } }
export function migrateLegacyChat(read: (key: string) => string | null, id: string): { library: ChatLibrary; error: string } {
  const session = newSession(id)
  let error = ''
  try {
    const history = read('codecircuit.chat.messages.v1')
    const draft = read('codecircuit.chat.draft.v1')
    if (history !== null) {
      const value: unknown = JSON.parse(history)
      if (!isMessages(value)) throw new Error('Invalid old history')
      session.messages = value
      if (value.length) session.title = 'Earlier conversation'
    }
    if (draft !== null) {
      const value: unknown = JSON.parse(draft)
      if (!isDraft(value)) throw new Error('Invalid old draft')
      session.draft = value
    }
  } catch {
    error = 'Some earlier chat data could not be read. Original storage keys have been retained. Export or copy important content before clearing browser data.'
  }
  return { library: { version: 1, activeId: id, sessions: [session] }, error }
}
export function updateChat(library: ChatLibrary, id: string, update: (session: ChatSession) => ChatSession): ChatLibrary {
  return { ...library, sessions: library.sessions.map((session) => session.id === id ? update(session) : session) }
}
