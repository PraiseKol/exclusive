'use client'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { errMsg } from '@/lib/util'

export default function About() {
  const router = useRouter()
  const [f, setF] = useState({ first: '', last: '', phone: '', gender: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [isOrg, setIsOrg] = useState<boolean | null>(null)
  const [o, setO] = useState({ name: '', handle: '', category: '', website: '', description: '' })
  const [orgId, setOrgId] = useState('')
  useEffect(() => {
    (async () => {
      const sb = createClient()
      const { data: { user } } = await sb.auth.getUser()
      if (!user) return setIsOrg(false)
      const { data: p } = await sb.from('profiles').select('kind,display_name').eq('id', user.id).single()
      if (p?.kind === 'organization') { setOrgId(user.id); setO((x) => ({ ...x, name: p.display_name ?? '' })) }
      setIsOrg(p?.kind === 'organization')
    })()
  }, [])
  async function submitOrg(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setErr('')
    try {
      const { error } = await createClient().rpc('update_org_profile', { p_org: orgId, p_name: o.name, p_handle: o.handle, p_category: o.category, p_website: o.website, p_description: o.description })
      if (error) throw error
      router.push('/home'); router.refresh()
    } catch (e2) { setErr(errMsg(e2)); setBusy(false) }
  }
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })
  const ok = f.first && f.last && f.gender

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setErr('')
    try {
      const sb = createClient()
      const { data } = await sb.auth.getUser()
      const uid = data.user?.id
      if (!uid) throw new Error('Please log in again')
      const a = await sb.from('profiles').update({ first_name: f.first.trim(), last_name: f.last.trim() }).eq('id', uid)
      if (a.error) throw a.error
      const b = await sb.from('profile_private').update({ phone: f.phone.trim() || null, gender: f.gender }).eq('id', uid)
      if (b.error) throw b.error
      router.push('/onboarding')
    } catch (e2) {
      setErr(errMsg(e2)); setBusy(false)
    }
  }

  if (isOrg === null) return <div className="auth"><div className="ac"><i className="logo" style={{ margin: 0 }} /></div></div>
  if (isOrg) {
    const okOrg = o.name.trim().length >= 2 && /^[a-z0-9_]{3,30}$/i.test(o.handle)
    return (
      <div className="auth">
        <form className="ac" onSubmit={submitOrg}>
          <i className="logo" style={{ margin: 0 }} />
          <h1>Set up your organization</h1>
          <label className="lab">Name<input className="t" value={o.name} maxLength={60} onChange={(e) => setO({ ...o, name: e.target.value })} /></label>
          <label className="lab">Handle (3–30 letters, numbers or underscores)<input className="t" value={o.handle} maxLength={30} autoCapitalize="none" onChange={(e) => setO({ ...o, handle: e.target.value.replace(/^@/, '') })} /></label>
          <label className="lab">Category (optional)<input className="t" value={o.category} maxLength={40} onChange={(e) => setO({ ...o, category: e.target.value })} /></label>
          <label className="lab">Website (optional)<input className="t" inputMode="url" value={o.website} maxLength={200} onChange={(e) => setO({ ...o, website: e.target.value })} /></label>
          <label className="lab">About (optional)<textarea value={o.description} maxLength={300} onChange={(e) => setO({ ...o, description: e.target.value })} /></label>
          {err && <div className="err" role="alert">{err}</div>}
          <div className="spacer" />
          <button className="btn" disabled={!okOrg || busy}>{busy ? 'Saving…' : 'Create organization'}</button>
        </form>
      </div>
    )
  }

  return (
    <div className="auth">
      <form className="ac" onSubmit={submit}>
        <i className="logo" style={{ margin: 0 }} />
        <h1>Tell us about yourself</h1>
        <label className="lab">First name<input className="t" value={f.first} onChange={set('first')} autoComplete="given-name" /></label>
        <label className="lab">Last name<input className="t" value={f.last} onChange={set('last')} autoComplete="family-name" /></label>
        <label className="lab">Phone number (optional)<input className="t" type="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" /></label>
        <div style={{ display: 'flex', gap: 10 }}>
          {['Male', 'Female'].map((g) => (
            <label key={g} className="opt" style={{ flex: 1 }}>
              <input type="radio" name="gender" value={g} checked={f.gender === g} onChange={set('gender')} /> {g}
            </label>
          ))}
        </div>
        {err && <div className="err" role="alert">{err}</div>}
        <div className="spacer" />
        <button className="btn" disabled={!ok || busy}>{busy ? 'Saving…' : 'Create account'}</button>
      </form>
    </div>
  )
}
