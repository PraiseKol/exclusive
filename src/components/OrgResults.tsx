'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { FollowButton } from '@/components/FollowButton'
import { createClient } from '@/lib/supabase/client'

type Org = { id: string; name: string; handle: string | null; avatar_url: string | null; category: string; description: string; followers: number; followed: boolean }

/** Organization search: browse the most followed organizations, or search by name, handle or category. */
export function OrgResults({ q, variant = 'grid', onNavigate }: { q: string; variant?: 'grid' | 'list'; onNavigate?: () => void }) {
  const [orgs, setOrgs] = useState<Org[] | null>(null)

  useEffect(() => {
    const term = q.trim()
    let alive = true
    const t = setTimeout(async () => {
      const { data } = await createClient().rpc('search_orgs', { p_query: term, p_limit: 30, p_offset: 0 })
      if (alive) setOrgs(((data ?? []) as any[]).map((o) => ({ ...o, followers: Number(o.followers) })))
    }, term ? 250 : 0)
    return () => { alive = false; clearTimeout(t) }
  }, [q])

  const empty = <div className="empty">{q.trim() ? 'No organizations match that. Try another name or category.' : 'No organizations yet. When an organization signs up, it will appear here.'}</div>
  const sub = (o: Org) => [o.handle ? '@' + o.handle : '', o.category, `${o.followers} follower${o.followers === 1 ? '' : 's'}`].filter(Boolean).join(' · ')

  if (orgs === null) return <div className="empty" style={{ padding: 24 }}>Loading…</div>
  if (orgs.length === 0) return empty

  if (variant === 'list') {
    return (
      <div className="sres">
        {orgs.map((o) => (
          <Link key={o.id} href={`/org/${o.id}`} className="row" onClick={onNavigate}>
            <Avatar name={o.name} url={o.avatar_url} size={40} />
            <div className="grow"><div style={{ fontSize: 15 }}>{o.name}</div><div className="sub">{sub(o)}</div></div>
            <span className="lk">View</span>
          </Link>
        ))}
      </div>
    )
  }

  return (
    <div style={{ padding: '0 16px' }}>
      <div className="grid" style={{ marginTop: 16 }}>
        {orgs.map((o) => (
          <div key={o.id} className="pc">
            <Link href={`/org/${o.id}`} className="pc-top">
              <Avatar name={o.name} url={o.avatar_url} size={64} />
              <b style={{ fontWeight: 500 }}>{o.name}</b>
              <span className="hl">{o.description || sub(o)}</span>
              <span className="sub" style={{ fontSize: 12 }}>{sub(o)}</span>
            </Link>
            <FollowButton orgId={o.id} initial={o.followed} className="pc-follow" />
          </div>
        ))}
      </div>
    </div>
  )
}
