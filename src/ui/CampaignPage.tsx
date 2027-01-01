import { useEffect, useMemo, useState } from 'preact/hooks'
import { deleteCampaign, findAccount, handleOf, SpaceBackend, type Account } from '../core/atproto'
import { LocalBackend, type Person } from '../core/backend'
import { changesFrom, idForSheet, matchCharacter, readFile, toBundle, type Parsed } from '../core/bundle'
import { chartRows, childrenOf, headOf, mainBranches, partyAt, shareProblem, withoutCharacter, withSheet, type Member } from '../core/history'
import { packInvite } from '../core/links'
import { emptySheet, newId, normalizeSheet, slugId, type Campaign, type Session, type Sheet } from '../core/model'
import { CampaignStore } from '../core/store'
import { campaignPath, go, siteLink } from './App'
import { CopyButton, Dialog, Field, Problem, Prose, saveFile, Select, Slots, useTask } from './bits'
import { Chart } from './Chart'
import { EditCampaign } from './EditCampaign'
import { CardFields, ExperienceFields, GearFields, NumberFields, PersonFields, StoryFields, TraitFields } from './fields'
import { srd } from '../core/srd'
import { PhotoButtons, Portrait } from './Photo'
import { PlayView } from './Play'
import { hasRevision, planOf } from '../core/rehearsal'
import { inOrder } from '../core/scenes'
import { putScenes, SceneList } from './Scenes'
import { RehearseView } from './Rehearse'
import { heritage, SheetView, Trackers } from './Sheet'
import { useStore } from './useStore'

interface Props { did: string; campaignKey: string; account: Account | null; session?: string; character?: string; /** Running the session, rather than reading it. */ play?: boolean; /** Practising it, and leaving notes. */ rehearse?: boolean; /** Which files to show, when editing the campaign directly. */ edit?: string }

export function CampaignPage({ did, campaignKey, account, session: sid, character, edit, play, rehearse }: Props) {
  const store = useMemo(() => new CampaignStore(did === 'local' ? new LocalBackend(campaignKey) : new SpaceBackend(account!, did, campaignKey)), [])
  useStore(store)
  const [dialog, setDialog] = useState<'invite' | 'people' | 'file' | 'about' | ''>('')
  // On a phone the sessions and tools fold away, so the session itself comes first.
  const [menu, setMenu] = useState(false)
  useEffect(() => setMenu(false), [sid, character, edit])

  useEffect(() => {
    store.load().then(() => { if (store.campaign && store.role !== 'gm' && store.backend instanceof SpaceBackend) store.backend.takeSeat().catch(() => {}) })
    const refresh = () => { if (document.visibilityState === 'visible') store.load() }
    const leaving = (e: BeforeUnloadEvent) => { if (store.pending) { store.flush(); e.preventDefault() } }
    // Players follow along during a game, and the GM sees what an agent changes in another window.
    const timer = setInterval(refresh, 30_000)
    document.addEventListener('visibilitychange', refresh)
    addEventListener('beforeunload', leaving)
    return () => { store.flush(); clearInterval(timer); document.removeEventListener('visibilitychange', refresh); removeEventListener('beforeunload', leaving) }
  }, [])

  const c = store.campaign
  useEffect(() => { document.title = c ? `${c.profile.name} | Daggersky` : 'Daggersky'; return () => { document.title = 'Daggersky' } }, [c?.profile.name])
  if (store.error) return <main class="narrow"><h1>Can’t open this campaign</h1><Problem text={store.error} />{account && <p>You’re signed in as @{account.handle}. If your GM added a different account, sign out and use that one.</p>}<button onClick={() => store.load()}>Try again</button></main>
  if (!c) return <p class="loading" role="status">Opening the campaign…</p>

  const gm = store.role === 'gm'
  const main = mainBranches(c)[0] ?? c.branches[0]
  const played = c.sessions.find((s) => s.id === sid) ?? (main && headOf(c.sessions, main.id)) ?? c.sessions[0]
  const member = character && played ? partyAt(c.sessions, played.id).find((m) => m.id === character) : undefined

  if (play && gm && played?.id === sid) return <PlayView store={store} c={c} session={played!} home={campaignPath(did, campaignKey, played!.id)} place={`${did}/${campaignKey}`} />

  if (rehearse && gm && played?.id === sid) return <RehearseView key={sid} store={store} c={c} session={played!} home={campaignPath(did, campaignKey, played!.id)} campaign={campaignPath(did, campaignKey)} />

  return (
    <main class="campaign">
      <div class={menu ? 'side open' : 'side'}>
        <header>
          <h1>{c.profile.name}</h1>
          <button class="menu" aria-expanded={menu} aria-controls="campaign-menu" onClick={() => setMenu(!menu)}>{menu ? 'Close' : gm ? 'Menu' : 'Sessions'}</button>
          {gm && store.save !== 'failed' && <p class="save" role="status">{store.save === 'saving' ? 'Saving…' : store.save === 'saved' ? 'All changes saved' : ''}</p>}
          {store.save === 'failed' && <div class="problem" role="alert">Not saved. {store.saveError} {store.signedOut && <><a href="#/" target="_blank">Sign in from a new tab</a>, so you don’t lose what you’ve changed here. Then: </>}<button onClick={() => store.retry()}>Try again</button></div>}
          {!gm && c.profile.pitch && <p>{c.profile.pitch}</p>}
        </header>
        <div class="side-body" id="campaign-menu" onClick={(e) => { if ((e.target as Element).closest('a, button')) setMenu(false) }}>
          <Chart campaign={c} did={did} campaignKey={campaignKey} current={edit === undefined ? played?.id : undefined} gm={store.role !== 'player'} />
          {gm && <div class="tools">
            <section><h2>Players</h2>
              <button onClick={() => setDialog('invite')}>Invite a player</button>
              {store.backend.people && <button onClick={() => setDialog('people')}>Who can see this</button>}
            </section>
            <section><h2>Campaign</h2>
              <a href={`${campaignPath(did, campaignKey)}/edit`} aria-current={edit !== undefined ? 'page' : undefined}>Edit campaign</a>
              <button onClick={() => setDialog('file')}>Import or export</button>
              <button onClick={() => setDialog('about')}>Settings</button>
            </section>
          </div>}
        </div>
      </div>
      <div class="main">
        {edit !== undefined ? <EditCampaign store={store} path={edit} back={campaignPath(did, campaignKey)} />
          : !played ? <p>The GM hasn’t shared any sessions yet.</p>
          : member ? <CharacterPanel key={`${played.id}/${member.id}`} store={store} c={c} session={played} member={member} back={campaignPath(did, campaignKey, played.id)} />
          : <SessionPanel key={played.id} store={store} c={c} session={played} me={account?.did} base={{ did, campaignKey }} />}
      </div>
      {dialog === 'invite' && <InviteDialog store={store} c={c} account={account} onClose={() => setDialog('')} />}
      {dialog === 'people' && <PeopleDialog store={store} onClose={() => setDialog('')} />}
      {dialog === 'file' && <FileDialog store={store} c={c} session={played} pathTo={(id) => campaignPath(did, campaignKey, id)} onClose={() => setDialog('')} />}
      {dialog === 'about' && <SettingsDialog store={store} c={c} account={account} onClose={() => setDialog('')} />}
    </main>
  )
}

const photoOf = (c: Campaign, id: string) => c.photos.find((p) => p.id === id)?.image

/* ---- One session ---- */

function SessionPanel({ store, c, session: s, me, base }: { store: CampaignStore; c: Campaign; session: Session; me?: string; base: { did: string; campaignKey: string } }) {
  const gm = store.role === 'gm', sees = store.role !== 'player'
  const [editing, setEditing] = useState(gm && !s.summary)
  const [noting, setNoting] = useState(gm && !c.notes.find((n) => n.id === `session.${s.id}`)?.body)
  const [fork, setFork] = useState(false)
  const [adding, setAdding] = useState(false)
  const t = useTask()
  const party = partyAt(c.sessions, s.id).sort((a, b) => Number(b.sheet.playerDid === me && !!me) - Number(a.sheet.playerDid === me && !!me))
  const note = c.notes.find((n) => n.id === `session.${s.id}`) ?? { id: `session.${s.id}`, body: '' }
  const record = c.plays.find((p) => p.id === s.id), running = record && !record.endedAt
  const review = c.reviews.find((r) => r.id === s.id)
  const next = childrenOf(c.sessions, s.id).find((x) => x.branch === s.branch)
  const set = (patch: Partial<Session>) => store.setSession({ ...s, ...patch })
  const open = (id: string) => go(campaignPath(base.did, base.campaignKey, id).slice(1))

  const startNext = () => {
    const id = slugId(`${s.branch === 'main' ? '' : s.branch + '-'}session-${c.sessions.filter((x) => x.branch === s.branch).length}`, c.sessions.map((x) => x.id))
    store.setSession({ id, branch: s.branch, parent: s.id, title: 'Next session', status: 'planned', summary: '', party: [], shared: false }, 0)
    open(id)
  }
  return <>
    <header class="session-head">
      {gm ? <input class="title" aria-label="Session title" value={s.title} maxLength={200} onInput={(e) => set({ title: e.currentTarget.value })} /> : <h2>{s.title}</h2>}
      {gm && <div class="meta">
        <Select label="Status" value={s.status} options={[{ value: 'planned', label: 'Planned' }, { value: 'played', label: 'Played' }]} onChange={(v) => set({ status: v as Session['status'] })} />
        <Field label="Date" type="date" value={s.playedOn ?? ''} onInput={(v) => set({ playedOn: v || undefined })} />
        <div class="share">
          <p>{s.shared ? 'The party can see this session.' : 'Only you can see this session.'}</p>
          <button disabled={t.busy} onClick={() => t.run(() => store.share(s.id, !s.shared))}>{s.shared ? 'Hide from the party' : 'Share with the party'}</button>
        </div>
      </div>}
      {gm && <div class="actions"><button class="primary play-button" onClick={() => go(`${campaignPath(base.did, base.campaignKey, s.id).slice(1)}/play`)}><svg viewBox="0 0 16 26" aria-hidden="true"><path d="M8 0l2.600 9.200L16 11l-5.400 1.800L8 26l-2.600-13.200L0 11l5.400-1.800z" /></svg>{running ? 'Carry on playing' : 'Play this session'}</button><button onClick={() => go(`${campaignPath(base.did, base.campaignKey, s.id).slice(1)}/rehearse`)}>{review?.before ? (hasRevision(review, planOf(c, s.id)) ? 'See Claude’s new version' : 'Rehearse (notes are with Claude)') : review?.remarks.length ? `Rehearse (${review.remarks.length} ${review.remarks.length === 1 ? 'note' : 'notes'})` : 'Rehearse'}</button></div>}
      <Problem text={t.error} />
    </header>

    <section class="summary">
      <div class="section-head"><h3>What happened</h3>{gm && <button class="plain" onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit'}</button>}</div>
      {gm && editing ? <Field label="Summary for the party" hint={s.shared ? 'Everyone in the party can read this.' : 'The party will be able to read this once you share the session.'} rows={10} value={s.summary} max={100000} onInput={(summary) => set({ summary })} />
        : s.summary ? <Prose text={s.summary} /> : <p class="hint">Nothing written yet.</p>}
    </section>

    {sees && <section class="gmnotes">
      <div class="section-head"><h3>GM notes</h3><p>{gm ? 'Never shown to players' : 'Shared with you as co-GM'}</p>{gm && <button class="plain" onClick={() => setNoting(!noting)}>{noting ? 'Done' : 'Edit'}</button>}</div>
      <Slots label="Fear" kind="fear" value={note.fear ?? 0} max={12} onChange={gm ? (fear) => store.setNote({ ...note, fear }) : undefined} />
      {gm && noting ? <Field label="Notes" rows={8} value={note.body} max={100000} onInput={(body) => store.setNote({ ...note, body })} /> : note.body ? <Prose text={note.body} /> : <p class="hint">Nothing written yet.</p>}
    </section>}

    {gm && <SceneList store={store} c={c} session={s} />}

    <section class="party">
      <div class="section-head"><h3>The party</h3>{gm && <button class="plain" onClick={() => setAdding(true)}>Add a character</button>}</div>
      {party.length === 0 && <p class="hint">{gm ? 'No one here yet. Invite a player, import their sheets, or add someone yourself.' : 'No characters have been added yet.'}</p>}
      <ul class="members">{party.map((m) => (
        <li>
          <div class="member-head"><Portrait photo={photoOf(c, m.id)} sheet={m.sheet} /><div>
            <a href={campaignPath(base.did, base.campaignKey, s.id, m.id)}><strong>{m.sheet.name}</strong></a>
            <span class="sub">{heritage(m.sheet)}{m.sheet.player && <>{heritage(m.sheet) && ', '}played by {m.sheet.playerDid === me && me ? 'you' : m.sheet.player}</>}</span>
          </div></div>
          <Trackers sheet={m.sheet} onChange={gm ? (sheet) => store.setSession(withSheet(s, m.id, sheet)) : undefined} />
        </li>
      ))}</ul>
    </section>

    {gm && <section class="onward">
      {next ? <button onClick={() => open(next.id)}>Go to “{next.title}”</button> : <button class="primary" onClick={startNext}>Start the next session</button>}
      <button onClick={() => setFork(true)}>Fork from here</button>
      {c.sessions.length > 1 && <button class="danger" onClick={() => {
        const later = childrenOf(c.sessions, s.id)
        if (later.length) return t.setError(`“${later[0].title}” follows on from this. Delete that first.`)
        if (confirm(`Delete “${s.title}”, its notes, its scenes, and any character changes made in it? This can’t be undone.`)) { store.removeSession(s.id); open(s.parent ?? c.sessions.find((x) => x.id !== s.id)!.id) }
      }}>Delete session</button>}
    </section>}
    {fork && <ForkDialog store={store} c={c} from={s} onClose={() => setFork(false)} onDone={open} />}
    {adding && <AddDialog store={store} c={c} session={s} onClose={() => setAdding(false)} />}
  </>
}

function ForkDialog({ store, c, from, onClose, onDone }: { store: CampaignStore; c: Campaign; from: Session; onClose: () => void; onDone: (id: string) => void }) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState('oneshot')
  const party = partyAt(c.sessions, from.id)
  return <Dialog title={`Fork from “${from.title}”`} onClose={onClose}>
    <form onSubmit={(e) => {
      e.preventDefault()
      if (!name.trim()) return
      const branch = slugId(name, [...c.branches.map((b) => b.id), ...c.sessions.map((s) => s.id)])
      store.setBranch({ id: branch, name: name.trim(), kind: kind as 'main' | 'oneshot' })
      store.setSession({ id: branch, branch, parent: from.id, title: name.trim(), status: 'planned', summary: '', party: [], shared: false }, 0)
      onDone(branch); onClose()
    }}>
      <p>It starts with the party exactly as they were at the end of “{from.title}”{party.length > 0 && `: ${party.map((m) => m.sheet.name).join(', ')}`}. What happens there won’t change the main story.</p>
      <Field label="Name" value={name} onInput={setName} max={200} placeholder="A Christmas Carol" />
      <Select label="Kind" value={kind} options={[{ value: 'oneshot', label: 'One-off' }, { value: 'main', label: 'A second main line' }]} onChange={setKind} />
      <button class="primary" disabled={!name.trim()}>Create fork</button>
    </form>
  </Dialog>
}

function AddDialog({ store, c, session, onClose }: { store: CampaignStore; c: Campaign; session: Session; onClose: () => void }) {
  const [name, setName] = useState('')
  const here = new Set(partyAt(c.sessions, session.id).map((m) => m.id))
  // Anyone from elsewhere in the campaign can be brought over, using their latest sheet on each branch.
  const others: { m: Member; from: Session }[] = []
  for (const b of c.branches) { const head = headOf(c.sessions, b.id); if (head) for (const m of partyAt(c.sessions, head.id)) if (!here.has(m.id) && !others.some((o) => o.m.id === m.id)) others.push({ m, from: head }) }
  return <Dialog title="Add a character" onClose={onClose}>
    {others.length > 0 && <section><h3>From elsewhere in this campaign</h3><ul class="entries">{others.map(({ m, from }) => <li><button onClick={() => { store.setSession(withSheet(session, m.id, m.sheet), 0); onClose() }}><strong>{m.sheet.name}</strong><span>As they were in “{from.title}”</span></button></li>)}</ul></section>}
    <form onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; const sheet = { ...emptySheet(), name: name.trim() }; store.setSession(withSheet(session, idForSheet(sheet, c), sheet), 0); onClose() }}>
      <h3>Someone new</h3>
      <Field label="Name" value={name} onInput={setName} max={120} />
      <p class="hint">This makes a blank sheet for you to fill in. To have a player make their own, close this and choose “Invite a player”.</p>
      <button class="primary" disabled={!name.trim()}>Add character</button>
    </form>
  </Dialog>
}

/* ---- One character ---- */

function CharacterPanel({ store, c, session, member, back }: { store: CampaignStore; c: Campaign; session: Session; member: Member; back: string }) {
  const gm = store.role === 'gm'
  const [draft, setDraft] = useState<Sheet>()
  // While editing, a new photo waits for Save like everything else. Null means take it away.
  const [newPhoto, setNewPhoto] = useState<string | null>()
  const photo = photoOf(c, member.id)
  const note = c.notes.find((n) => n.id === `character.${member.id}`) ?? { id: `character.${member.id}`, body: '' }
  const from = c.sessions.find((s) => s.id === member.changedIn)
  const set = (patch: Partial<Sheet>) => setDraft((d) => ({ ...d!, ...patch }))
  const save = (sheet: Sheet, delay?: number) => store.setSession(withSheet(session, member.id, sheet), delay)
  const main = mainBranches(c)[0], head = main && headOf(c.sessions, main.id)
  const canReturn = gm && head && session.branch !== main.id
  const later = childrenOf(c.sessions, session.id).length > 0

  if (draft) return <>
    <h2>Editing {member.sheet.name}</h2>
    <p class="hint">Changes are recorded in “{session.title}”, so earlier sessions keep the sheet they had.{later && ' Later sessions that have their own version of this sheet won’t change.'}</p>
    <div class="character-head"><Portrait photo={newPhoto === null ? undefined : newPhoto ?? photo} sheet={draft} large /><div><strong>Photo</strong><p class="hint">One for the whole campaign, so it shows in earlier sessions too.</p><PhotoButtons name={draft.name || 'this character'} photo={newPhoto === null ? undefined : newPhoto ?? photo} onChange={(image) => setNewPhoto(image ?? null)} /></div></div>
    <PersonFields sheet={draft} set={set} />
    <fieldset class="group"><legend>Class and heritage</legend><div class="grid2">
      <Select label="Class" value={draft.class} blank="None" options={srd.classes.map((x) => x.name)} onChange={(v) => set({ class: v || undefined, subclass: undefined })} />
      <Select label="Subclass" value={draft.subclass} blank="None" options={srd.classes.find((x) => x.name === draft.class)?.subclasses ?? []} onChange={(v) => set({ subclass: v || undefined })} />
      <Select label="Ancestry" value={draft.ancestry} blank="None" options={srd.ancestries.map((x) => x.name)} onChange={(v) => set({ ancestry: v || undefined })} />
      <Select label="Mixed with" value={draft.ancestry2} blank="No one" options={srd.ancestries.map((x) => x.name)} onChange={(v) => set({ ancestry2: v || undefined })} />
      <Select label="Community" value={draft.community} blank="None" options={srd.communities.map((x) => x.name)} onChange={(v) => set({ community: v || undefined })} />
    </div></fieldset>
    <NumberFields sheet={draft} set={set} />
    <TraitFields sheet={draft} set={set} free />
    <GearFields sheet={draft} set={set} />
    <ExperienceFields sheet={draft} set={set} />
    <StoryFields sheet={draft} set={set} />
    <CardFields sheet={draft} set={set} />
    <div class="actions sticky"><button onClick={() => { setDraft(undefined); setNewPhoto(undefined) }}>Discard changes</button><button class="primary" onClick={() => { save(normalizeSheet({ ...draft, playerDid: member.sheet.playerDid }), 0); if (newPhoto !== undefined) store.setPhoto(member.id, newPhoto ?? undefined); setDraft(undefined); setNewPhoto(undefined) }}>Save {draft.name || 'character'}</button></div>
  </>

  return <>
    <p><a href={back}>Back to {session.title}</a></p>
    <div class="character-head">
      <Portrait photo={photo} sheet={member.sheet} large />
      <div>
        <div class="section-head"><h2>{member.sheet.name}</h2>{gm && <button onClick={() => setDraft(member.sheet)}>Edit sheet</button>}</div>
        {member.sheet.concept && <p class="lede">{member.sheet.concept}</p>}
        <p class="hint">{member.sheet.player && `Played by ${member.sheet.player}. `}{from && from.id !== session.id ? `Unchanged since “${from.title}”.` : `Last changed in “${session.title}”.`}</p>
        {gm && <PhotoButtons name={member.sheet.name} photo={photo} onChange={(image) => store.setPhoto(member.id, image)} />}
      </div>
    </div>
    {store.role !== 'player' && <section class="gmnotes"><div class="section-head"><h3>GM notes</h3><p>Never shown to players</p></div>{gm ? <Field label={`Notes on ${member.sheet.name}`} rows={3} value={note.body} onInput={(body) => store.setNote({ ...note, body })} /> : <Prose text={note.body} />}</section>}
    <SheetView sheet={member.sheet} showGaps={gm} onChange={gm ? (s) => save(s) : undefined} />
    {gm && <section class="onward">
      {canReturn && <button onClick={() => { if (confirm(`Bring ${member.sheet.name} into “${head.title}” as they are now? This replaces any sheet they have there.`)) { store.setSession(withSheet(head, member.id, member.sheet), 0); location.hash = campaignPath(store.backend.did, store.backend.key, head.id, member.id) } }}>Bring into the main story</button>}
      <button class="danger" onClick={() => { if (confirm(`Take ${member.sheet.name} out of the party from “${session.title}” on? Earlier sessions keep them.`)) { store.setSession(withoutCharacter(c.sessions, session, member.id), 0); location.hash = back } }}>Remove from here on</button>
    </section>}
  </>
}

/* ---- Inviting, sharing, importing ---- */

function InviteDialog({ store, c, account, onClose }: { store: CampaignStore; c: Campaign; account: Account | null; onClose: () => void }) {
  const [label, setLabel] = useState('')
  const [names, setNames] = useState(true)
  const [link, setLink] = useState('')
  const t = useTask()
  const make = async (id: string) => {
    const main = mainBranches(c)[0], head = main && headOf(c.sessions.filter((s) => s.shared), main.id)
    const party = names && head ? partyAt(c.sessions, head.id).map((m) => ({ name: m.sheet.name, what: heritage(m.sheet) })) : []
    setLink(siteLink(`#/invite/${await packInvite({ campaign: c.profile.name, pitch: c.profile.pitch, gm: account ? `@${account.handle}` : '', did: store.backend.did, key: store.backend.key, invite: id, party })}`))
  }
  const open = c.invites.filter((i) => !i.usedAt), used = c.invites.filter((i) => i.usedAt)
  return <Dialog title="Invite a player" onClose={onClose}>
    {link ? <>
      <p>Send this to {label || 'your player'}. It walks them through making a character, then gives them a link to send back to you. Opening that link is how you add them.</p>
      <input class="link" readOnly value={link} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} />
      <div class="actions"><CopyButton primary text={link} label="Copy invite link" /><button onClick={() => { setLink(''); setLabel('') }}>Invite someone else</button></div>
    </> : <>
      <form onSubmit={(e) => { e.preventDefault(); t.run(async () => { const id = newId(); store.setInvite({ id, label: label.trim(), createdAt: new Date().toISOString() }); await make(id) }) }}>
        <Field label="Who’s it for?" hint="Only you see this. It helps you keep track." value={label} onInput={setLabel} max={120} />
        <label class="check"><input type="checkbox" checked={names} onChange={(e) => setNames(e.currentTarget.checked)} /><span>Show them who’s already in the party</span></label>
        <button class="primary" disabled={t.busy}>Create invite link</button>
      </form>
      {open.length > 0 && <section><h3>Waiting for an answer</h3><ul class="rows">{open.map((i) => <li><span>{i.label || 'Unnamed invite'}</span><button onClick={() => { setLabel(i.label); make(i.id) }}>Show link</button><button class="plain" onClick={() => store.removeInvite(i.id)}>Forget</button></li>)}</ul></section>}
      {used.length > 0 && <section><h3>Used</h3><ul class="rows">{used.map((i) => <li><span>{i.label || 'Unnamed invite'}{i.usedFor && `: ${i.usedFor}`}</span></li>)}</ul></section>}
    </>}
  </Dialog>
}

function PeopleDialog({ store, onClose }: { store: CampaignStore; onClose: () => void }) {
  const [people, setPeople] = useState<(Person & { handle: string })[]>()
  const [handle, setHandle] = useState('')
  const [role, setRole] = useState<Person['role']>('player')
  const t = useTask()
  const load = async () => setPeople(await Promise.all((await store.backend.people!.list()).map(async (p) => ({ ...p, handle: await handleOf(p.did) }))))
  useEffect(() => { t.run(load) }, [])
  const change = (did: string, to: Person['role'] | null) => t.run(async () => { await store.backend.people!.set(did, to); await load() })
  const partyLink = siteLink(campaignPath(store.backend.did, store.backend.key))
  return <Dialog title="Who can see this" onClose={onClose}>
    <p>Players see the sessions you’ve shared and the characters in them. A co-GM also sees hidden sessions and your GM notes. Nobody but you can change anything.</p>
    {people === undefined ? !t.error && <p role="status">Loading…</p> : people.length === 0 ? <p>Only you so far.</p>
      : <ul class="rows">{people.map((p) => <li><span>@{p.handle}</span><select aria-label={`Role for ${p.handle}`} value={p.role} disabled={t.busy} onChange={(e) => change(p.did, e.currentTarget.value as Person['role'])}><option value="player">Player</option><option value="cogm">Co-GM</option></select><button disabled={t.busy} onClick={() => confirm(`Stop @${p.handle} seeing this campaign? A page they already have open can keep working for up to an hour.`) && change(p.did, null)}>Remove</button></li>)}</ul>}
    <form onSubmit={(e) => { e.preventDefault(); t.run(async () => { const did = await findAccount(handle); if (did === store.backend.did) throw new Error('That’s you. You can already see everything.'); await store.backend.people!.set(did, role); setHandle(''); await load() }) }}>
      <div class="pair"><Field label="Add by handle" value={handle} onInput={setHandle} placeholder="becky.bsky.social" /><Select label="As" value={role} options={[{ value: 'player', label: 'Player' }, { value: 'cogm', label: 'Co-GM' }]} onChange={(v) => setRole(v as Person['role'])} /></div>
      <button class="primary" disabled={t.busy || !handle.trim()}>Add to the campaign</button>
    </form>
    <Problem text={t.error} />
    <section><h3>Campaign link</h3><p>Send this to people you’ve added. It only opens for them.</p><input class="link" readOnly value={partyLink} aria-label="Campaign link" onFocus={(e) => e.currentTarget.select()} /><CopyButton text={partyLink} label="Copy campaign link" /></section>
  </Dialog>
}

const agentBrief = (json: string) => `Below is my Daggerheart campaign as a JSON file. Make the changes I ask for and give me back the whole file, still valid JSON, so I can import it.

- Keep every "id", "branch" and "parent" exactly as it is. New ids use lowercase letters, numbers and hyphens.
- A session holds only the sheets that changed in it. Anyone not listed carries over from the session in "parent". To change a character, put their complete sheet in the "party" of the session where the change happened.
- "summary" is read by the players. "notes", "campaignNotes" and "characterNotes" are for me alone: never copy anything from them into a summary, title or sheet. The same goes for "scenes", "prep" and "play", which hold my plans and how a session went.
- New sessions should have "shared": false, so I can check them first.

${json}`

function FileDialog({ store, c, session, pathTo, onClose }: { store: CampaignStore; c: Campaign; session?: Session; pathTo: (session: string) => string; onClose: () => void }) {
  const [text, setText] = useState('')
  const [parsed, setParsed] = useState<Parsed>()
  const [skip, setSkip] = useState<Set<number>>(new Set())
  const t = useTask()
  const read = (s: string) => { setText(s); setParsed(undefined); setSkip(new Set()); t.setError(''); if (s.trim()) t.run(() => setParsed(readFile(s))) }
  const json = () => JSON.stringify(toBundle(c), null, 2)
  const [into, setInto] = useState(session?.id ?? '')
  const replaced = inOrder(c.scenes, into).length
  const addScenes = () => t.run(async () => { if (parsed?.type !== 'scenes') return; await putScenes(store, c, into, parsed.source); onClose(); go(pathTo(into).slice(1)) })
  const changes = parsed?.type === 'campaign' ? changesFrom(c, parsed.campaign) : []
  const pick = (i: number) => setSkip((s) => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n })
  const party = session ? partyAt(c.sessions, session.id) : []
  const Row = ({ i, title, detail }: { i: number; title: string; detail: string }) => <li><label class="check"><input type="checkbox" checked={!skip.has(i)} onChange={() => pick(i)} /><span><strong>{title}</strong><br />{detail}</span></label></li>

  const applyCampaign = () => t.run(async () => {
    if (parsed?.type !== 'campaign') return
    const chosen = changes.filter((_, i) => !skip.has(i))
    // Check the result as a whole, since leaving one change out can break another.
    const sessions = [...c.sessions.filter((s) => !chosen.some((x) => x.kind === 'session' && x.value.id === s.id)), ...chosen.flatMap((x) => (x.kind === 'session' ? [x.value] : []))]
    const branches = new Set([...c.branches.map((b) => b.id), ...chosen.flatMap((x) => (x.kind === 'branch' ? [x.value.id] : []))])
    for (const s of sessions) {
      if (!branches.has(s.branch)) throw new Error(`“${s.title}” needs its branch. Tick that as well.`)
      if (s.parent && !sessions.some((x) => x.id === s.parent)) throw new Error(`“${s.title}” follows a session you’ve left out. Tick that as well.`)
      const problem = s.shared && shareProblem(sessions, s, true)
      if (problem) throw new Error(problem)
    }
    store.apply(chosen, parsed.campaign.profile)
    await store.flush()
    if (store.save === 'failed') throw new Error(store.saveError)
    onClose()
  })
  const addCharacters = () => {
    if (parsed?.type !== 'characters' || !session) return
    let next = session, working = c
    parsed.sheets.forEach((sheet, i) => {
      if (skip.has(i)) return
      const same = matchCharacter(sheet, partyAt(working.sessions, session.id))
      next = withSheet(next, same?.id ?? idForSheet(sheet, working), { ...sheet, playerDid: same?.sheet.playerDid })
      working = { ...working, sessions: working.sessions.map((s) => (s.id === session.id ? next : s)) }
    })
    store.setSession(next, 0); onClose()
  }
  return <Dialog title="Import or export" onClose={onClose} wide>
    <section>
      <h3>Bring something in</h3>
      <p>Paste or choose a campaign file, a scenes file, a Heartforge export or a single character. You’ll see what would change before anything does.</p>
      <Field label="File contents" rows={5} value={text} onInput={read} />
      <label class="button">Choose a file<input type="file" class="sr" accept=".json,application/json" onChange={async (e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) read(await f.text()) }} /></label>
      <Problem text={t.error} />
      {parsed?.type === 'campaign' && (changes.length === 0 ? <p>That file matches what’s here. There’s nothing to change.</p> : <>
        <h4>What would change</h4>
        <ul class="bare">{changes.map((x, i) => <Row i={i} title={x.label} detail={x.detail} />)}</ul>
        <p class="hint">Anything missing from the file is left alone.</p>
        <button class="primary" disabled={t.busy || skip.size === changes.length} onClick={applyCampaign}>Apply {changes.length - skip.size} change{changes.length - skip.size === 1 ? '' : 's'}</button>
      </>)}
      {parsed?.type === 'characters' && session && <>
        <h4>Add to “{session.title}”</h4>
        <ul class="bare">{parsed.sheets.map((s, i) => <Row i={i} title={s.name} detail={`${heritage(s) || 'No class yet'}. ${matchCharacter(s, party) ? 'Replaces the sheet they have now' : 'Joins the party'}`} />)}</ul>
        <button class="primary" disabled={skip.size === parsed.sheets.length} onClick={addCharacters}>Add {parsed.sheets.length - skip.size} character{parsed.sheets.length - skip.size === 1 ? '' : 's'}</button>
      </>}
      {parsed?.type === 'scenes' && (c.sessions.length === 0 ? <p>Scenes belong to a session, and this campaign has none yet.</p> : <>
        <h4>{parsed.scenes.length === 1 ? 'One scene' : `${parsed.scenes.length} scenes`}</h4>
        <p>{parsed.scenes.map((x) => x.title).join(', ')}.</p>
        <Select label="Which session are they for?" value={into} options={chartRows(c).reverse().map(({ session: s, branch }) => ({ value: s.id, label: branch.kind === 'main' ? s.title : `${s.title} (${branch.name})` }))} onChange={setInto} />
        {replaced > 0 && <p><strong>This replaces the {replaced === 1 ? 'scene' : `${replaced} scenes`} already in that session.</strong></p>}
        <button class="primary" disabled={t.busy || !into} onClick={addScenes}>{replaced ? 'Replace the scenes' : 'Add the scenes'}</button>
      </>)}
    </section>
    <section>
      <h3>Take it out</h3>
      <p>The file holds everything, <strong>including your GM notes and hidden sessions</strong>, so don’t send it to players.</p>
      <div class="actions">
        <button onClick={() => saveFile(`${c.profile.name}.campaign.json`, json())}>Save campaign file</button>
        <CopyButton text={() => agentBrief(JSON.stringify({ ...toBundle(c), photos: undefined }, null, 2))} label="Copy for an AI assistant" />
      </div>
      <p class="hint">The second button copies the campaign with instructions for editing it. Paste it into a chat, ask for what you want, then paste the answer above.</p>
    </section>
  </Dialog>
}

function SettingsDialog({ store, c, account, onClose }: { store: CampaignStore; c: Campaign; account: Account | null; onClose: () => void }) {
  const [typed, setTyped] = useState('')
  const t = useTask()
  const main = mainBranches(c)
  return <Dialog title="Settings" onClose={onClose}>
    <Field label="Campaign name" value={c.profile.name} max={200} onInput={(name) => store.setProfile({ ...c.profile, name })} />
    <Field label="Pitch" hint="People you invite and everyone in the party can see this." rows={3} max={4000} value={c.profile.pitch} onInput={(pitch) => store.setProfile({ ...c.profile, pitch })} />
    <Field label="GM notes on the whole campaign" hint="Recurring people, places, secrets and house rules. Never shown to players." rows={6} max={100000} value={c.notes.find((n) => n.id === 'campaign')?.body ?? ''} onInput={(body) => store.setNote({ id: 'campaign', body })} />
    <h3>Branches</h3>
    {c.branches.map((b) => <Field label={b.kind === 'main' ? (main.length > 1 ? 'Main line' : 'Main story') : 'One-off'} value={b.name} max={200} onInput={(name) => store.setBranch({ ...b, name })} />)}
    <section class="danger-zone">
      <h3>Delete this campaign</h3>
      <p>This removes every session, character and note for everyone. It can’t be undone, so save a copy from “Import or export” first.</p>
      <Field label="Type the campaign’s name to confirm" value={typed} onInput={setTyped} />
      <button class="danger" disabled={t.busy || typed.trim() !== c.profile.name.trim()} onClick={() => t.run(async () => {
        await store.flush()
        if (store.backend instanceof LocalBackend) LocalBackend.destroy(store.backend.key); else await deleteCampaign(account!, store.backend.key)
        go('/')
      })}>Delete campaign</button>
      <Problem text={t.error} />
    </section>
  </Dialog>
}
