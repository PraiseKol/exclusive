'use client'
import { useState } from 'react'
import { OrgResults } from '@/components/OrgResults'
import { SearchTabs, type Scope } from '@/components/SearchTabs'
import { SearchView } from '@/components/SearchView'

export default function Search() {
  const [q, setQ] = useState('')
  const [scope, setScope] = useState<Scope>('people')
  return (
    <>
      <div className="comp">
        <input className="t" type="search" aria-label="Search" placeholder={scope === 'orgs' ? 'Search organizations...' : 'Search mentors, topics...'} value={q} onChange={(e) => setQ(e.target.value)} style={{ borderRadius: 999 }} />
        <SearchTabs scope={scope} onChange={setScope} className="stabs" />
      </div>
      {scope === 'orgs' ? <OrgResults q={q} /> : <SearchView q={q} />}
    </>
  )
}
