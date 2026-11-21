import Link from 'next/link'
import { ComposerBar } from '@/components/ComposerBar'
import { FocusedItem } from '@/components/FocusedItem'
import { InfiniteFeed } from '@/components/InfiniteFeed'
import { loadFocus, loadFollowing, loadHome } from '@/lib/feed'
import { createClient } from '@/lib/supabase/server'

export default async function Home({ searchParams }: { searchParams: Promise<{ focus?: string; feed?: string }> }) {
  const { focus, feed } = await searchParams
  const following = feed === 'following'
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  const [{ items, next }, { data: me }, focused] = await Promise.all([
    following ? loadFollowing(sb) : loadHome(sb),
    sb.from('profiles').select('display_name,avatar_url').eq('id', user!.id).single(),
    loadFocus(sb, focus),
  ])
  return (
    <>
      <ComposerBar name={me?.display_name ?? ''} url={me?.avatar_url ?? null} />
      <div className="tabs eq feedtabs" role="tablist" aria-label="Feed">
        <Link href="/home" role="tab" aria-selected={!following} className={following ? '' : 'on'} replace>For you</Link>
        <Link href="/home?feed=following" role="tab" aria-selected={following} className={following ? 'on' : ''} replace>Following</Link>
      </div>
      {focus && !focused && <div className="tip" style={{ margin: '12px 20px' }}>That post is no longer available.</div>}
      {focused && <FocusedItem item={focused} meId={user!.id} feed="home" />}
      <InfiniteFeed key={following ? 'following' : 'home'} source={following ? 'following' : 'home'} initial={items} next={next} meId={user!.id} exclude={focused ? focused.k + focused.id : undefined}
        empty={following
          ? <div className="empty">Posts from organizations you follow show up here. Find some in <Link className="lk" href="/search">Search</Link> under Organizations.</div>
          : <div className="empty">No posts yet. Send a mentor request from Search to build your network, or explore Global Posts.</div>} />
    </>
  )
}
