import { useEffect, useState } from 'react'
import { authenticatedFetch } from './authClient'
export default function AIProviderNotice() {
  const [notice, setNotice] = useState('Cloud mode sends prompts, code, and approved file text to Google; local mode processes them on this server. Checking the configured provider...')
  useEffect(() => {
    const controller = new AbortController()
    authenticatedFetch('/api/ai/provider', {signal:controller.signal}).then(async response => {
      if (!response.ok) throw new Error('Provider lookup failed')
      const data = await response.json()
      if (typeof data.notice === 'string' && typeof data.label === 'string' && !controller.signal.aborted) setNotice(data.label + ': ' + data.notice + (data.daily_limit ? ` This installation shares a maximum of ${data.daily_limit} cloud requests per UTC day.` : ''))
    }).catch(() => { if (!controller.signal.aborted) setNotice('Provider status could not be checked. Cloud mode sends prompts, code and approved file text to Google. Refresh before sending confidential content.') })
    return () => controller.abort()
  }, [])
  return <p className="panel-description" style={{padding:'14px 16px',border:'1px solid var(--border)',borderRadius:10,lineHeight:1.7}}>{notice}</p>
}
