import { redirect } from 'next/navigation'
import { OrgsView } from './OrgsView'
import { createClient } from '@/lib/supabase/server'

export default async function Orgs() {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  const { data: prof } = await sb.from('profiles').select('kind').eq('id', user!.id).single()
  if (prof?.kind === 'organization') redirect(`/org/${user!.id}`)
  const [{ data: owned }, { data: mem }, { data: fol }] = await Promise.all([
    sb.from('organizations').select('id,name,tier,avatar_url').eq('owner_id', user!.id).order('created_at'),
    sb.from('org_members').select('org_id,role,status,org:organizations(id,name,tier,owner_id,avatar_url)').eq('user_id', user!.id),
    sb.from('org_follows').select('org_id,org:organizations(id,name,handle,avatar_url)').eq('follower_id', user!.id).order('created_at', { ascending: false }),
  ])
  const rows = (mem ?? []) as any[]
  return <OrgsView owned={(owned ?? []) as any[]} member={rows.filter((m) => m.status === 'active')} invites={rows.filter((m) => m.status === 'pending')} following={(fol ?? []) as any[]} />
}
