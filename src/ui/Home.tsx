import { useEffect, useState } from 'preact/hooks'
import { createSpaces, handleOf, listCampaigns, signIn, SpaceBackend, type Account } from '../core/atproto'
import { LocalBackend } from '../core/backend'
import { readFile } from '../core/bundle'
import { newId, type Campaign } from '../core/model'
import { createCampaign } from '../core/store'
import { campaignPath, go } from './App'
import { Field, Problem, useTask } from './bits'

export function SignIn() {
  const [handle, setHandle] = useState('')
  const t = useTask()
  return (
    <form class="signin" onSubmit={(e) => { e.preventDefault(); if (handle.trim()) t.run(() => signIn(handle)) }}>
      <Field label="Your handle" hint="Any atproto account works, including a Bluesky one." value={handle} onInput={setHandle} placeholder="you.bsky.social" auto="username" />
      <button class="primary" disabled={t.busy || !handle.trim()}>{t.busy ? 'Opening your account…' : 'Sign in'}</button>
      <Problem text={t.error} />
    </form>
  )
}

const fresh = (name: string, pitch: string): Campaign => ({
  profile: { name, pitch, createdAt: new Date().toISOString() }, notes: [], invites: [], photos: [], scenes: [], preps: [], plays: [],
  branches: [{ id: 'main', name: 'Main story', kind: 'main' }],
  sessions: [{ id: 'session-0', branch: 'main', title: 'Session zero', status: 'planned', summary: '', party: [], shared: true }],
})

interface Entry { did: string; key: string; name: string; where: string }

export function Home({ account }: { account: Account | null }) {
  const [list, setList] = useState<Entry[]>()
  const [name, setName] = useState('')
  const [pitch, setPitch] = useState('')
  const t = useTask()
  const loading = useTask()

  useEffect(() => {
    const local = LocalBackend.list().map((l) => ({ did: 'local', key: l.key, name: l.name, where: 'Only on this device' }))
    setList(account ? undefined : local)
    if (account) loading.run(async () => {
      try {
        const found = await listCampaigns(account)
        const remote = await Promise.all(found.map(async (f) => {
          const where = f.mine ? 'You run this' : `Run by @${await handleOf(f.did)}`
          try {
            const { party } = await new SpaceBackend(account, f.did, f.key).load()
            return { ...f, name: party.find((r) => r.collection === 'campaign')?.value.name ?? 'Untitled campaign', where }
          } catch { return { ...f, name: 'Campaign not available', where: `${where}. It may have been deleted, or your access removed` } }
        }))
        setList([...remote, ...local])
      } catch (e) { setList(local); throw e }
    })
  }, [account])

  const create = (c: Campaign) => t.run(async () => {
    const key = newId()
    const backend = account ? await createSpaces(account, key) : new LocalBackend(key)
    await createCampaign(backend, c)
    go(campaignPath(backend.did, key).slice(1))
  })
  const fromFile = (text: string) => t.run(() => {
    const r = readFile(text)
    if (r.type === 'campaign') return create(r.campaign)
    if (r.type === 'scenes') throw new Error('That’s a file of scenes, and scenes belong to a session. Open the campaign, choose “Import or export”, and bring it in there.')
    const c = fresh(r.sheets.length === 1 ? 'New campaign' : 'New campaign', '')
    c.sessions[0].party = r.sheets.map((sheet, i) => ({ id: `character-${i + 1}`, sheet }))
    return create(c)
  })

  return (
    <main class="home">
      <section class="intro">
        <h1>Every session, and every road not taken</h1>
        <p>Keep a Daggerheart campaign as a line of sessions. Fork a one-off from any of them without disturbing the main story. Players see what happened, and your GM notes stay yours.</p>
        {!account && <SignIn />}
        {!account && <p class="hint">Campaigns are saved in your own account’s storage, not on a server of ours. Signing in gives this site access to its own campaign data and nothing else: it can’t read or write your posts.</p>}
      </section>

      <section class="campaigns">
        <h2>Your campaigns</h2>
        {list === undefined ? <p role="status">Looking for your campaigns…</p>
          : list.length === 0 ? <p>None yet. Start one below, or open the link your GM sent you.</p>
          : <ul class="entries">{list.map((c) => <li><a href={campaignPath(c.did, c.key)}><strong>{c.name}</strong><span>{c.where}</span></a></li>)}</ul>}
        <Problem text={loading.error} />

        <form class="panel" onSubmit={(e) => { e.preventDefault(); if (name.trim()) create(fresh(name.trim(), pitch.trim())) }}>
          <h3>{account ? 'Start a campaign' : 'Try it without an account'}</h3>
          {!account && <p class="hint">This keeps the campaign in this browser only. You can export it and bring it into an account later.</p>}
          <Field label="Name" value={name} onInput={setName} max={200} />
          <Field label="Pitch" hint="A line or two. People you invite will see it." value={pitch} onInput={setPitch} rows={2} max={2000} />
          <div class="actions">
            <button class="primary" disabled={t.busy || !name.trim()}>{t.busy ? 'Setting up…' : 'Start campaign'}</button>
            <label class="button">Start from a file<input type="file" class="sr" accept=".json,application/json" disabled={t.busy} onChange={async (e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) fromFile(await f.text()) }} /></label>
          </div>
          <Problem text={t.error} />
        </form>
      </section>
    </main>
  )
}
