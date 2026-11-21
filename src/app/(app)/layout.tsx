import { redirect } from 'next/navigation'
import { AppShell } from '@/components/AppShell'
import { Rail } from '@/components/Rail'
import { createClient } from '@/lib/supabase/server'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/welcome')
  const [{ data: me }, { count }, { count: pending }, { data: rc }, { data: flags }, { count: toPay }] = await Promise.all([
    sb.from('profiles').select('id,display_name,avatar_url,premium_tier,username,grade,kind').eq('id', user.id).single(),
    sb.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('read', false),
    sb.from('mentor_requests').select('id', { count: 'exact', head: true }).eq('mentor_id', user.id).eq('status', 'pending'),
    sb.rpc('my_rating_counts'),
    sb.from('account_flags').select('is_admin,suspended_at').eq('id', user.id).maybeSingle(),
    sb.from('connections').select('id', { count: 'exact', head: true }).eq('mentee_id', user.id).eq('status', 'awaiting_payment'),
  ])
  if (!me || !me.display_name) redirect('/about')
  if (me.kind === 'organization') {
    const { data: o } = await sb.from('organizations').select('handle').eq('id', user.id).maybeSingle()
    if (!o?.handle) redirect('/about')
  }
  const counts = { up: Number((rc as any)?.up ?? 0), down: Number((rc as any)?.down ?? 0) }
  return (
    <AppShell me={{ ...me, is_admin: !!flags?.is_admin }} suspended={!!flags?.suspended_at} email={user.email ?? ''} unread={count ?? 0} pendingReq={(pending ?? 0) + (toPay ?? 0)} counts={counts}
      rail={<Rail meId={user.id} tier={me.premium_tier} isOrg={me.kind === 'organization'} />}>
      {children}
    </AppShell>
  )
}
