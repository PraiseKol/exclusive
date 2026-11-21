'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Avatar } from '@/components/Avatar'
import { toast, toastErr } from '@/components/Modal'
import { createClient } from '@/lib/supabase/client'
import { errMsg } from '@/lib/util'

const ROLE: Record<string, string> = { management: 'Management', middle: 'Middle level', ambassador: 'Ambassador' }

export function OrgsView({ owned, member, invites, following }: { owned: any[]; member: any[]; invites: any[]; following: any[] }) {
  const sb = createClient()
  const router = useRouter()

  async function respond(orgId: string, status: 'active' | 'declined') {
    const { data: { user } } = await sb.auth.getUser()
    const { error } = await sb.from('org_members').update({ status }).eq('org_id', orgId).eq('user_id', user!.id)
    if (error) return toastErr(errMsg(error))
    toast(status === 'active' ? 'You joined the organization' : 'Invitation declined'); router.refresh()
  }

  return (
    <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 22 }}>
      <h2 style={{ margin: 0, fontSize: 22 }}>Organizations</h2>

      <section className="tip" style={{ fontSize: 14, lineHeight: 1.5 }}>
        <b>Looking for organizations?</b> Find and follow them in <Link className="lk" href="/search">Search</Link> under Organizations. Following is free and you don’t need to be mentored by anyone.
        <div style={{ marginTop: 6 }}>Want to start one? An organization has its own account and login. Sign up again with a different email and choose Organization.</div>
      </section>

      {invites.length > 0 && (
        <section>
          <b>Invitations</b>
          {invites.map((i) => (
            <div key={i.org_id} className="row" style={{ padding: '10px 0' }}>
              <div className="grow" style={{ whiteSpace: 'normal' }}><Link className="lk" href={`/org/${i.org_id}`}>{i.org?.name}</Link><div className="sub">Invited as {ROLE[i.role]}</div></div>
              <button className="btn sec" onClick={() => respond(i.org_id, 'declined')}>Decline</button>
              <button className="btn" onClick={() => respond(i.org_id, 'active')}>Join</button>
            </div>
          ))}
        </section>
      )}

      {owned.length > 0 && (
        <section>
          <b>Organizations you manage</b>
          {owned.map((o) => (
            <Link key={o.id} href={`/org/${o.id}`} className="row" style={{ padding: '10px 0' }}>
              <Avatar name={o.name} url={o.avatar_url} size={40} />
              <div className="grow">{o.name}<div className="sub">{o.tier > 0 ? `Tier ${o.tier}` : 'Free plan'}</div></div><span className="lk">Open</span>
            </Link>
          ))}
        </section>
      )}

      {member.length > 0 && (
        <section>
          <b>Organizations you belong to</b>
          {member.map((m) => (
            <Link key={m.org_id} href={`/org/${m.org_id}`} className="row" style={{ padding: '10px 0' }}>
              <Avatar name={m.org?.name} url={m.org?.avatar_url} size={40} />
              <div className="grow">{m.org?.name}<div className="sub">{ROLE[m.role]}</div></div><span className="lk">Open</span>
            </Link>
          ))}
        </section>
      )}

      <section>
        <b>Organizations you follow</b>
        {following.length === 0 && <p className="sub" style={{ margin: '6px 0 0' }}>You are not following any organizations yet.</p>}
        {following.map((f) => (
          <Link key={f.org_id} href={`/org/${f.org_id}`} className="row" style={{ padding: '10px 0' }}>
            <Avatar name={f.org?.name} url={f.org?.avatar_url} size={40} />
            <div className="grow">{f.org?.name}{f.org?.handle && <div className="sub">@{f.org.handle}</div>}</div><span className="lk">Open</span>
          </Link>
        ))}
      </section>
    </div>
  )
}
