import { useEffect, useMemo, useState } from 'preact/hooks'
import { findAccount, SpaceBackend, type Account } from '../core/atproto'
import { LocalBackend } from '../core/backend'
import { idForSheet, matchCharacter } from '../core/bundle'
import { headOf, mainBranches, partyAt, withSheet } from '../core/history'
import { unpackCharacter, type CharacterLink } from '../core/links'
import { CampaignStore } from '../core/store'
import { campaignPath, go } from './App'
import { Problem, Select, useTask } from './bits'
import { SignIn } from './Home'
import { SheetView } from './Sheet'
import { useStore } from './useStore'

/** Where the GM lands when a player sends their character back. */
export function AddCharacter({ link, account }: { link: string; account: Account | null }) {
  const [c, setC] = useState<CharacterLink>()
  const [error, setError] = useState('')
  useEffect(() => { unpackCharacter(link).then(setC, (e) => setError(e.message)) }, [link])
  if (error) return <main class="narrow"><h1>This character won’t open</h1><Problem text={error} /></main>
  if (!c) return <p class="loading" role="status">Opening the character…</p>
  const mine = c.did === 'local' ? LocalBackend.list().some((l) => l.key === c.key) : account?.did === c.did
  return (
    <main class="narrow wide">
      <h1>{c.sheet.name}{c.sheet.player ? `, played by ${c.sheet.player}` : ''}</h1>
      {mine ? <Accept c={c} account={account} />
        : c.did === 'local' ? <div class="panel"><p>This was made for a campaign kept on one device. Open the link in the browser where that campaign lives.</p></div>
        : account ? <div class="panel"><p>This character was made for someone else’s campaign. Their GM needs to open the link to add it.</p></div>
        : <div class="panel"><p>If you’re the GM, sign in to add {c.sheet.name} to your campaign.</p><SignIn /></div>}
      <SheetView sheet={c.sheet} showGaps />
    </main>
  )
}

function Accept({ c, account }: { c: CharacterLink; account: Account | null }) {
  const store = useMemo(() => new CampaignStore(c.did === 'local' ? new LocalBackend(c.key) : new SpaceBackend(account!, c.did, c.key)), [])
  useStore(store)
  useEffect(() => void store.load(), [])
  const [target, setTarget] = useState('')
  const [invite, setInvite] = useState(true)
  const t = useTask()
  const data = store.campaign
  if (store.error) return <Problem text={store.error} />
  if (!data) return <p role="status">Opening your campaign…</p>
  const session = data.sessions.find((s) => s.id === target) ?? headOf(data.sessions, mainBranches(data)[0]?.id ?? data.branches[0]?.id) ?? data.sessions[0]
  if (!session) return <Problem text="This campaign has no sessions to add a character to." />
  const found = data.invites.find((i) => i.id === c.invite)
  const same = matchCharacter(c.sheet, partyAt(data.sessions, session.id))
  const warning = !found ? 'This didn’t come from an invite you have open. Check who sent it before adding it.'
    : found.usedAt ? `The invite for ${found.label || 'this player'} has already been used${found.usedFor ? `, for ${found.usedFor}` : ''}.` : ''

  const accept = () => t.run(async () => {
    // Look the account up first, so a typo stops everything before anything is saved.
    const did = c.handle && invite && store.backend.people ? await findAccount(c.handle) : undefined
    const id = same?.id ?? idForSheet(c.sheet, data)
    const sheet = { ...c.sheet, playerDid: did ?? same?.sheet.playerDid }
    store.setSession(withSheet(session, id, sheet), 0)
    if (found) store.setInvite({ ...found, usedAt: new Date().toISOString(), usedFor: c.sheet.name })
    await store.flush()
    if (store.save === 'failed') throw new Error(store.saveError)
    if (did) await store.backend.people!.set(did, 'player')
    go(campaignPath(c.did, c.key, session.id, id).slice(1))
  })
  return (
    <div class="panel">
      <p>Add {c.sheet.name} to <strong>{data.profile.name}</strong>.</p>
      {warning && <p class="problem">{warning}</p>}
      <Select label="Joins in" value={session.id} options={data.sessions.map((s) => ({ value: s.id, label: `${s.title} (${data.branches.find((b) => b.id === s.branch)?.name})` }))} onChange={setTarget} />
      {same && <p class="hint">{same.sheet.name} is already in the party. This replaces their sheet from this session on. Earlier sessions keep the old one.</p>}
      {c.handle && store.backend.people && <label class="check"><input type="checkbox" checked={invite} onChange={(e) => setInvite(e.currentTarget.checked)} /><span>Let @{c.handle} see the party and the sessions you’ve shared. Your GM notes stay hidden.</span></label>}
      <div class="actions"><button class="primary" disabled={t.busy} onClick={accept}>{t.busy ? 'Adding…' : `${same ? 'Replace' : 'Add'} ${c.sheet.name}`}</button></div>
      <Problem text={t.error} />
    </div>
  )
}
