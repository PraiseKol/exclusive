'use client'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { errMsg } from '@/lib/util'
import { toast, toastErr } from './Modal'

/** Follow is open to every person: one way, no mentorship needed. */
export function FollowButton({ orgId, initial, onChange, className = '' }: { orgId: string; initial: boolean; onChange?: (followed: boolean) => void; className?: string }) {
  const [on, setOn] = useState(initial)
  const [busy, setBusy] = useState(false)

  async function toggle() {
    if (busy) return
    setBusy(true)
    const sb = createClient()
    const { data: { user } } = await sb.auth.getUser()
    if (!user) { setBusy(false); return toastErr('Please log in again') }
    const next = !on
    setOn(next)
    const { error } = next
      ? await sb.from('org_follows').insert({ follower_id: user.id, org_id: orgId })
      : await sb.from('org_follows').delete().eq('follower_id', user.id).eq('org_id', orgId)
    setBusy(false)
    if (error && !/duplicate/i.test(error.message)) { setOn(!next); return toastErr(errMsg(error)) }
    onChange?.(next)
    if (next) toast('Following. Their posts will show on your Home.')
  }

  return (
    <button className={(on ? 'bo' : 'btn') + ' followbtn ' + className} aria-pressed={on} disabled={busy} onClick={toggle}>
      {on ? 'Following' : 'Follow'}
    </button>
  )
}
