import { useEffect, useState } from 'react'
import { authenticatedFetch } from './authClient'
export default function ExecutionProviderNotice() {
  const [notice,setNotice]=useState('Checking execution provider. Hosted mode sends submitted code and input to Wandbox; local mode uses Docker on this server.')
  useEffect(() => {
    const controller=new AbortController()
    authenticatedFetch('/api/execution/provider',{signal:controller.signal}).then(async response => {
      if (!response.ok) throw new Error('Provider lookup failed')
      const data=await response.json()
      if (typeof data.label==='string' && typeof data.notice==='string' && !controller.signal.aborted) setNotice(data.label+': '+data.notice+(data.daily_limit ? ` This installation shares ${data.daily_limit} run reservations per UTC day; each practice test uses one.` : data.provider === 'wandbox' ? ' No installation daily cap is configured; provider rate limits still apply.' : ''))
    }).catch(() => {if (!controller.signal.aborted) setNotice('Execution provider status unavailable. Hosted mode sends code and input to Wandbox. Refresh before running confidential code.')})
    return () => controller.abort()
  },[])
  return <p className="panel-description" style={{padding:'14px 16px',border:'1px solid var(--border)',borderRadius:10,lineHeight:1.7}}>{notice}</p>
}
