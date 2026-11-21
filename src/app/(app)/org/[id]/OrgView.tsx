'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { FollowButton } from '@/components/FollowButton'
import { InfiniteFeed } from '@/components/InfiniteFeed'
import { Modal, toast, toastErr } from '@/components/Modal'
import { startCheckout } from '@/lib/checkout'
import type { Page } from '@/lib/feed'
import { pathFromPublicUrl, prepareImage, uploadOptions } from '@/lib/image'
import { ORG_FREE_SEATS, ORG_PLANS, PERIOD_DAYS, money } from '@/lib/plans'
import { createClient } from '@/lib/supabase/client'
import { INTERESTS, errMsg } from '@/lib/util'

const ROLES = ['management', 'middle', 'ambassador'] as const
const ROLE: Record<string, string> = { management: 'Management', middle: 'Middle level', ambassador: 'Ambassadors' }
const CAPS: Record<string, number[]> = { management: [1, 1, 3, 5], middle: [3, 3, 5, 10], ambassador: [0, 1, 3, 5] } // free, tier 1, 2, 3

export function OrgView({ org, members, meId, first, followers, followed, viewerIsPerson }: {
  org: any; members: any[]; meId: string; first: Page; followers: number; followed: boolean; viewerIsPerson: boolean
}) {
  const sb = createClient()
  const router = useRouter()
  const owner = org.owner_id === meId
  const own = org.id === meId // the organization's own login
  const me = members.find((m) => m.user_id === meId)
  const canPost = owner || (me?.status === 'active' && ['management', 'ambassador'].includes(me.role))
  const [q, setQ] = useState('')
  const [found, setFound] = useState<any[]>([])
  const [role, setRole] = useState<(typeof ROLES)[number]>('middle')
  const [paying, setPaying] = useState<number | null>(null)
  const [edit, setEdit] = useState(false)
  const [count, setCount] = useState(followers)

  const used = (r: string) => members.filter((m) => m.role === r && ['active', 'pending'].includes(m.status)).length
  const team = members.filter((m) => m.status === 'active')

  async function search(v: string) {
    setQ(v)
    const term = v.trim().replace(/[%,()"]/g, '')
    if (term.length < 2) return setFound([])
    const { data } = await sb.from('profiles').select('id,display_name,headline,avatar_url').eq('kind', 'person').neq('display_name', '').ilike('display_name', `%${term}%`).limit(8)
    const taken = new Set(members.map((m) => m.user_id))
    setFound((data ?? []).filter((p: any) => !taken.has(p.id)))
  }
  async function invite(uid: string) {
    const { error } = await sb.from('org_members').insert({ org_id: org.id, user_id: uid, role, status: 'pending' })
    if (error) return toastErr(errMsg(error))
    toast('Invitation sent'); setQ(''); setFound([]); router.refresh()
  }
  async function remove(uid: string) {
    const { error } = await sb.from('org_members').delete().eq('org_id', org.id).eq('user_id', uid)
    if (error) return toastErr(errMsg(error))
    toast(uid === meId ? 'You left the organization' : 'Member removed'); router.refresh()
  }
  async function respond(status: 'active' | 'declined') {
    const { error } = await sb.from('org_members').update({ status }).eq('org_id', org.id).eq('user_id', meId)
    if (error) return toastErr(errMsg(error))
    toast(status === 'active' ? 'You joined the organization' : 'Invitation declined'); router.refresh()
  }
  async function upgrade(t: 1 | 2 | 3) {
    setPaying(t)
    const ok = await startCheckout({ kind: 'org_premium', tier: t, orgId: org.id })
    if (!ok) setPaying(null)
  }

  return (
    <div className="orgpage">
      <header className="orgh">
        <Avatar name={org.name} url={org.avatar_url} size={96} />
        <div className="orgh-main">
          <h1>{org.name}</h1>
          <div className="sub">
            {org.handle ? `@${org.handle}` : ''}{org.handle && org.category ? ' · ' : ''}{org.category}
            {org.tier > 0 && <span className="chip" style={{ marginLeft: 8 }}>Tier {org.tier}</span>}
          </div>
          {org.description && <p className="orgh-about">{org.description}</p>}
          {org.website && <a className="lk" href={org.website} target="_blank" rel="noopener noreferrer nofollow">{org.website.replace(/^https?:\/\//, '')}</a>}
          <div className="orgh-stats"><b>{count.toLocaleString()}</b> follower{count === 1 ? '' : 's'}<span aria-hidden="true"> · </span><b>{team.length}</b> on the team</div>
        </div>
        <div className="orgh-act">
          {owner
            ? <button className="btn sec" onClick={() => setEdit(true)}>Edit profile</button>
            : viewerIsPerson && <FollowButton orgId={org.id} initial={followed} onChange={(f) => setCount((c) => Math.max(0, c + (f ? 1 : -1)))} />}
        </div>
      </header>

      {me?.status === 'pending' && (
        <div className="tip" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', margin: '0 0 14px' }}>
          <span style={{ flex: 1 }}>You’re invited to join as {ROLE[me.role]}.</span>
          <button className="btn sec" onClick={() => respond('declined')}>Decline</button><button className="btn" onClick={() => respond('active')}>Join</button>
        </div>
      )}

      <section className="orgsec">
        <div className="orgsec-head">
          <h2>Posts</h2>
          {canPost && <button className="btn" onClick={() => window.dispatchEvent(new Event('open-composer'))}>Write a post</button>}
        </div>
        {canPost && !own && <p className="sub" style={{ fontSize: 13, margin: '0 0 8px' }}>In the composer, choose “Post as {org.name}” and who can see it.</p>}
        <InfiniteFeed source="org-posts" arg={org.id} initial={first.items} next={first.next} meId={meId} endNote={false}
          empty={<div className="empty">{owner ? 'No posts yet. Write your first post to introduce your organization.' : 'No posts you can see yet.'}</div>} />
      </section>

      <section className="orgsec">
        <div className="orgsec-head"><h2>Team</h2></div>
        {team.length === 0 && !owner && <p className="sub" style={{ margin: 0 }}>This organization has not listed a team yet.</p>}
        {ROLES.map((r) => {
          const list = members.filter((m) => m.role === r && (m.status === 'active' || owner || m.user_id === meId))
          if (!list.length && !owner) return null
          return (
            <div key={r} style={{ marginTop: 8 }}>
              <div className="sub" style={{ fontSize: 13 }}>{ROLE[r]}{owner ? ` · ${used(r)}/${CAPS[r][org.tier]} seats` : ''}</div>
              {list.map((m) => (
                <div key={m.user_id} className="row" style={{ padding: '6px 0' }}>
                  <Avatar name={m.user.display_name} url={m.user.avatar_url} size={36} />
                  <Link href={`/profile/${m.user_id}`} className="grow"><div>{m.user.display_name}</div><div className="sub">{m.status === 'pending' ? 'Invitation pending' : m.user.headline}</div></Link>
                  {(owner && m.user_id !== meId) && <button className="lk" onClick={() => remove(m.user_id)}>Remove</button>}
                  {(!owner && m.user_id === meId) && <button className="lk" onClick={() => remove(m.user_id)}>Leave</button>}
                </div>
              ))}
            </div>
          )
        })}
        <p className="sub" style={{ fontSize: 13, margin: '10px 0 0' }}>Post audiences: Public is visible to everyone, Followers adds the people who follow, and Members is the team and their mentees (two layers).</p>
      </section>

      {owner && (
        <section className="orgsec">
          <div className="orgsec-head"><h2>Invite someone</h2></div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input className="t" placeholder="Search people by name" value={q} onChange={(e) => search(e.target.value)} style={{ flex: '1 1 180px' }} />
            <select value={role} onChange={(e) => setRole(e.target.value as (typeof ROLES)[number])} style={{ flex: '0 1 150px', width: 'auto' }} aria-label="Role">
              {ROLES.map((r) => <option key={r} value={r}>{ROLE[r]}</option>)}
            </select>
          </div>
          {found.map((p) => (
            <div key={p.id} className="row" style={{ padding: '6px 0' }}>
              <Avatar name={p.display_name} url={p.avatar_url} size={32} />
              <div className="grow"><div>{p.display_name}</div><div className="sub">{p.headline}</div></div>
              <button className="btn" onClick={() => invite(p.id)}>Invite</button>
            </div>
          ))}
        </section>
      )}

      {owner && (
        <section className="orgsec">
          <div className="orgsec-head"><h2>Plan</h2><span className="chip">{org.tier > 0 ? `Tier ${org.tier}` : 'Free plan'}</span></div>
          <p className="sub" style={{ margin: '0 0 10px' }}>Free: {ORG_FREE_SEATS}.{org.tier_expires_at && org.tier > 0 ? ` Your plan runs to ${new Date(org.tier_expires_at).toLocaleDateString('en-GB')}.` : ''}</p>
          <div style={{ display: 'grid', gap: 10 }}>
            {([1, 2, 3] as const).map((t) => (
              <div key={t} className={'plan' + (org.tier === t ? ' cur' : '')}>
                <div className="planh"><b style={{ fontWeight: 500 }}>Tier {t} · {money(ORG_PLANS[t].priceKobo)} / {PERIOD_DAYS} days</b>{org.tier === t && <span className="chip">Current</span>}</div>
                <div className="sub" style={{ fontSize: 13, marginBottom: 8 }}>{ORG_PLANS[t].seats}</div>
                <button className="btn" disabled={paying !== null || org.tier > t} onClick={() => upgrade(t)}>{org.tier === t ? 'Renew' : org.tier > t ? `Available after ${org.tier_expires_at ? new Date(org.tier_expires_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'your plan ends'}` : 'Choose Tier ' + t}</button>
              </div>
            ))}
          </div>
        </section>
      )}

      {edit && <EditOrg org={org} meId={meId} onClose={() => setEdit(false)} />}
    </div>
  )
}

function EditOrg({ org, meId, onClose }: { org: any; meId: string; onClose: () => void }) {
  const sb = createClient()
  const router = useRouter()
  const [f, setF] = useState({ name: org.name ?? '', handle: org.handle ?? '', category: org.category ?? '', website: org.website ?? '', description: org.description ?? '' })
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)

  async function save() {
    setBusy(true)
    let newPath: string | null = null
    try {
      let avatar: string | null = null
      if (file) {
        const { blob, ext } = await prepareImage(file, 'avatar')
        newPath = `${meId}/org-${Date.now()}.${ext}`
        const up = await sb.storage.from('avatars').upload(newPath, blob, uploadOptions(blob))
        if (up.error) throw up.error
        avatar = sb.storage.from('avatars').getPublicUrl(newPath).data.publicUrl
      }
      const { error } = await sb.rpc('update_org_profile', {
        p_org: org.id, p_name: f.name, p_handle: f.handle, p_category: f.category, p_website: f.website, p_description: f.description, p_avatar: avatar,
      })
      if (error) throw error
      const old = newPath ? pathFromPublicUrl(org.avatar_url, 'avatars') : null
      if (old && old !== newPath) await sb.storage.from('avatars').remove([old])
      toast('Profile updated'); onClose(); router.refresh()
    } catch (e) {
      if (newPath) await sb.storage.from('avatars').remove([newPath])
      toastErr(errMsg(e)); setBusy(false)
    }
  }

  return (
    <Modal title="Edit organization profile" onClose={onClose}>
      <div className="mb">
        <label className="lab">Name<input className="t" value={f.name} maxLength={60} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label className="lab">Handle (letters, numbers, underscores)<input className="t" value={f.handle} maxLength={30} autoCapitalize="none" onChange={(e) => setF({ ...f, handle: e.target.value.replace(/^@/, '') })} /></label>
        <label className="lab">Category<input className="t" list="org-cats" value={f.category} maxLength={40} onChange={(e) => setF({ ...f, category: e.target.value })} />
          <datalist id="org-cats">{INTERESTS.map((i) => <option key={i} value={i} />)}</datalist></label>
        <label className="lab">Website<input className="t" type="url" inputMode="url" value={f.website} maxLength={200} placeholder="example.org" onChange={(e) => setF({ ...f, website: e.target.value })} /></label>
        <label className="lab">About<textarea value={f.description} maxLength={300} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
        <label className="lab">Logo (any size; we shrink it for you)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
        <div className="fr"><button className="btn sec" onClick={onClose}>Cancel</button><button className="btn" disabled={busy || f.name.trim().length < 2} onClick={save}>{busy ? 'Saving…' : 'Save'}</button></div>
      </div>
    </Modal>
  )
}
