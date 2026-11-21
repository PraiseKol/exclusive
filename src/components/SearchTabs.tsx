'use client'
export type Scope = 'people' | 'orgs'

/** People | Organizations switch used by Search and the search overlay. */
export function SearchTabs({ scope, onChange, className }: { scope: Scope; onChange: (s: Scope) => void; className?: string }) {
  return (
    <div className={'tabs eq ' + (className ?? '')} role="tablist" aria-label="Search in">
      {(['people', 'orgs'] as const).map((s) => (
        <button key={s} role="tab" aria-selected={scope === s} className={scope === s ? 'on' : ''} onClick={() => onChange(s)}>{s === 'people' ? 'People' : 'Organizations'}</button>
      ))}
    </div>
  )
}
