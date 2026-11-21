import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { Avatar } from './Avatar'
import { UpgradeButton } from './UpgradeButton'

export async function Rail({ meId, tier, isOrg = false }: { meId: string; tier: number; isOrg?: boolean }) {
  const sb = await createClient()
  const [{ data: conns }, { data: people }, { data: orgs }] = await Promise.all([
    sb.from('connections').select('mentor_id,mentee_id').eq('status', 'active'),
    sb.from('profiles').select('id,display_name,headline,avatar_url').eq('kind', 'person').neq('id', meId).neq('display_name', '').order('premium_tier', { ascending: false }).limit(30),
    sb.rpc('search_orgs', { p_query: '', p_limit: 12, p_offset: 0 }),
  ])
  const linked = new Set((conns ?? []).flatMap((c: any) => [c.mentor_id, c.mentee_id]))
  const sug = isOrg ? [] : (people ?? []).filter((p: any) => !linked.has(p.id)).slice(0, 5)
  const orgSug = ((orgs ?? []) as any[]).filter((o) => o.id !== meId && !o.followed).slice(0, 3)
  return (
    <>
      <div className="rail-scroll">
      {!isOrg && <div className="prem">
        <b>Go further with Premium</b>
        {tier > 0
          ? 'You are on Premium. Extra slots, DMs and scheduling are on.'
          : 'More mentorship slots, scheduling, post editing and a Tip Jar.'}
        {tier === 0 && <div><UpgradeButton /></div>}
      </div>}
      {!isOrg && <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h4 style={{ margin: 0 }}>Suggested for you</h4>
          <Link href="/search" className="sub">See All</Link>
        </div>
        {sug.length === 0 && <p className="sub">No suggestions yet.</p>}
        {sug.map((p: any) => (
          <div className="row" key={p.id}>
            <Avatar name={p.display_name} url={p.avatar_url} size={36} />
            <div className="grow"><div style={{ fontSize: 15 }}>{p.display_name}</div><div className="sub">{p.headline}</div></div>
            <Link className="lk" href={`/profile/${p.id}`}>View profile</Link>
          </div>
        ))}
      </div>}
      {orgSug.length > 0 && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h4 style={{ margin: 0 }}>Organizations to follow</h4>
            <Link href="/search" className="sub">See All</Link>
          </div>
          {orgSug.map((o: any) => (
            <div className="row" key={o.id}>
              <Avatar name={o.name} url={o.avatar_url} size={36} />
              <div className="grow"><div style={{ fontSize: 15 }}>{o.name}</div><div className="sub">{o.category || (o.handle ? '@' + o.handle : '')}</div></div>
              <Link className="lk" href={`/org/${o.id}`}>View</Link>
            </div>
          ))}
        </div>
      )}
      </div>
      <div className="ft"><Link href="/help">Help</Link> | <Link href="/privacy">Privacy Policy</Link> | <Link href="/terms">Terms of Service</Link> | <Link href="/data-protection">Data protection</Link><br />© 2026 Exclusive</div>
    </>
  )
}
