import { notFound } from 'next/navigation'
import { loadOrgPosts } from '@/lib/feed'
import { createClient } from '@/lib/supabase/server'
import { OrgView } from './OrgView'

export default async function OrgPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = await params
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  const id = raw === 'me' ? user!.id : raw
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const { data: org } = await sb.from('organizations').select('id,owner_id,name,handle,avatar_url,category,website,description,tier,tier_expires_at').eq('id', id).maybeSingle()
  if (!org) notFound()
  const [{ data: members }, posts, { data: info }, { data: viewer }] = await Promise.all([
    sb.from('org_members').select('user_id,role,status,user:profiles!org_members_user_id_fkey(id,display_name,avatar_url,headline)').eq('org_id', id),
    loadOrgPosts(sb, id),
    sb.rpc('org_follow_info', { p_org: id }),
    sb.from('profiles').select('kind').eq('id', user!.id).single(),
  ])
  return (
    <OrgView org={org as any} members={(members ?? []) as any[]} meId={user!.id} first={posts}
      followers={Number((info as any)?.followers ?? 0)} followed={!!(info as any)?.followed} viewerIsPerson={viewer?.kind !== 'organization'} />
  )
}
