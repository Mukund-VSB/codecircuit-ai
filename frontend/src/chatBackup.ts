import { isDraft, isMessages } from './chatSessions.ts'
import type { ChatSession } from './chatSessions.ts'
export const chatBackupLimit = 1024 * 1024
export type ChatPreview = Omit<ChatSession, 'id'>

export function parseChatBackup(text: string): ChatPreview {
  if (new TextEncoder().encode(text).byteLength > chatBackupLimit) throw new Error('Conversation backup exceeds the 1 MB limit.')
  let data: unknown
  try { data = JSON.parse(text) } catch (error) {
    throw new Error('This file is not valid JSON.', { cause: error })
  }
  if (!data || typeof data !== 'object' || !('application' in data) || data.application !== 'CodeCircuit.AI' ||
      !('messages' in data) || !isMessages(data.messages)) {
    throw new Error('Choose a CodeCircuit.AI conversation export with valid user/assistant exchanges. Project exports are not chat backups.')
  }
  if ('version' in data && data.version !== 1) throw new Error('This conversation backup version is not supported.')
  if ('kind' in data && data.kind !== 'conversation') throw new Error('This file is not a single conversation backup.')
  const title = 'title' in data ? data.title : 'Imported conversation'
  const draft = 'draft' in data ? data.draft : ''
  if (typeof title !== 'string' || !title.trim() || title.length > 80 || !isDraft(draft)) {
    throw new Error('The backup has an invalid title or draft.')
  }
  if (data.messages.length === 0 && !draft.trim()) throw new Error('This backup contains no messages or draft to restore.')
  // Copy only known fields: imported IDs and extra data cannot replace live state.
  return { title: title.trim(), draft, messages: data.messages.map((message) => ({
    role: message.role, content: message.content, ...(message.model ? { model: message.model } : {}),
  })) }
}
