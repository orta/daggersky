import type { Collection } from '../config'
import type { Backend, Rec, Scope } from './backend'
import type { Change } from './bundle'
import { shareProblem } from './history'
import { cleanPhoto } from './photo'
import { normalizePlay, normalizePrep, normalizeScene, type Play, type Prep, type Scene } from './scenes'
import { normalizeReview, type Plan, type Review } from './rehearsal'
import { isSignedOut } from './session'
import { normalizeSheet, type Branch, type Campaign, type Invite, type Note, type Photo, type Profile, type Session } from './model'

/** Turns stored records back into a campaign, ignoring anything malformed. */
export function assemble(party: Rec[], gm: Rec[] = []): Campaign {
  const pick = (recs: Rec[], c: Collection) => recs.filter((r) => r.collection === c && r.value && typeof r.value === 'object')
  // If a move between the two spaces was interrupted there can be two copies. The shared one wins.
  const merged = <T>(c: Collection, make: (r: Rec, shared: boolean) => T) => {
    const out = new Map<string, T>()
    for (const r of pick(gm, c)) out.set(r.id, make(r, false))
    for (const r of pick(party, c)) out.set(r.id, make(r, true))
    return [...out.values()]
  }
  const p = pick(party, 'campaign')[0]?.value
  return {
    profile: { name: String(p?.name ?? 'Untitled campaign'), pitch: String(p?.pitch ?? ''), createdAt: String(p?.createdAt ?? '') },
    branches: merged<Branch & { order: number }>('branch', (r) => ({ id: r.id, name: String(r.value.name), kind: r.value.kind === 'oneshot' ? 'oneshot' : 'main', order: Number(r.value.order) || 0 }))
      .sort((a, b) => a.order - b.order).map(({ order: _, ...b }) => b),
    sessions: merged<Session>('session', (r, shared) => ({
      id: r.id, branch: String(r.value.branch), parent: r.value.parent || undefined, title: String(r.value.title ?? 'Untitled'),
      status: r.value.status === 'played' ? 'played' : 'planned', playedOn: r.value.playedOn || undefined, summary: String(r.value.summary ?? ''),
      party: (Array.isArray(r.value.party) ? r.value.party : []).map((e: any) => (e.left ? { id: String(e.id), left: true } : { id: String(e.id), sheet: normalizeSheet(e.sheet) })),
      shared,
    })),
    notes: pick(gm, 'note').filter((r) => !/^(rehearsal|before)\./.test(r.id)).map((r) => ({ id: r.id, body: String(r.value.body ?? ''), fear: Number.isInteger(r.value.fear) ? r.value.fear : undefined })),
    invites: pick(gm, 'invite').map((r) => ({ id: r.id, label: String(r.value.label ?? ''), createdAt: String(r.value.createdAt ?? ''), usedAt: r.value.usedAt, usedFor: r.value.usedFor })),
    photos: merged<Photo>('photo', (r, shared) => ({ id: r.id, image: cleanPhoto(r.value.image) ?? '', shared })).filter((p) => p.image),
    scenes: pick(gm, 'scene').map((r) => normalizeScene(r.id, r.value)),
    preps: pick(gm, 'prep').map((r) => normalizePrep(r.id, r.value)),
    plays: pick(gm, 'play').map((r) => normalizePlay(r.id, r.value)),
    reviews: pick(gm, 'note').filter((r) => r.id.startsWith('rehearsal.')).map((r) => normalizeReview(r.id.slice(10), r.value, gm.find((x) => x.collection === 'note' && x.id === `before.${r.id.slice(10)}`)?.value?.plan)),
  }
}

export type SaveState = 'saved' | 'saving' | 'failed'

/** Holds one campaign, updates the screen straight away, and writes behind it. */
export class CampaignStore {
  campaign?: Campaign
  role: 'gm' | 'cogm' | 'player' = 'player'
  error?: string
  save: SaveState = 'saved'
  private listeners = new Set<() => void>()
  private timers = new Map<string, ReturnType<typeof setTimeout>>()
  private queued = new Map<string, () => Promise<void>>()
  private chain: Promise<void> = Promise.resolve()
  private running = 0
  private edits = 0

  constructor(public backend: Backend) {}
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => void this.listeners.delete(fn) }
  private emit = () => this.listeners.forEach((fn) => fn())
  get pending() { return this.queued.size > 0 || this.running > 0 || this.failed.size > 0 }

  async load() {
    if (this.pending) return // don't overwrite edits that haven't been saved yet
    const edits = this.edits
    try {
      const { party, gm } = await this.backend.load()
      if (this.pending || this.edits !== edits) return // edited while this was loading, so it's already out of date
      this.campaign = assemble(party, gm)
      this.role = this.backend.canEdit ? 'gm' : gm ? 'cogm' : 'player'
      this.error = undefined
    } catch (e) {
      if (!this.campaign) this.error = describeError(e)
    }
    this.emit()
  }

  private update(fn: (c: Campaign) => Campaign) { this.campaign = fn(this.campaign!); this.emit() }

  /** Runs writes one at a time. Repeated edits to the same thing collapse into the latest. */
  private queue(slot: string, job: () => Promise<void>, delay = 0) {
    this.edits++
    this.queued.set(slot, job)
    clearTimeout(this.timers.get(slot))
    this.timers.set(slot, setTimeout(() => this.run(slot), delay))
    this.save = 'saving'
    this.emit()
  }
  private run(slot: string) {
    clearTimeout(this.timers.get(slot))
    const job = this.queued.get(slot)
    if (!job) return
    this.queued.delete(slot)
    this.running++
    this.chain = this.chain.then(async () => {
      try { await job(); if (this.running === 1 && !this.queued.size && !this.failed.size) this.save = 'saved' }
      catch (e) { console.error(e); this.failed.set(slot, job); this.save = 'failed'; this.saveError = describeError(e); this.signedOut = isSignedOut(e) }
      finally { this.running--; this.emit() }
    })
  }
  private failed = new Map<string, () => Promise<void>>()
  saveError = ''
  /** The last save failed because the sign-in has gone, so trying again won't help until they sign in. */
  signedOut = false
  retry() { const jobs = [...this.failed]; this.failed.clear(); jobs.forEach(([slot, job]) => { if (!this.queued.has(slot)) this.queue(slot, job) }) }
  async flush() { for (const slot of [...this.queued.keys()]) this.run(slot); await this.chain }

  private put = (scope: Scope, c: Collection, id: string, v: object) => this.backend.put(scope, c, id, v)

  setProfile(p: Profile) { this.update((c) => ({ ...c, profile: p })); this.queue('profile', () => this.put('party', 'campaign', 'self', this.campaign!.profile), 600) }

  /** A branch is visible to the party once any of its sessions is. */
  private async writeBranch(id: string) {
    const b = this.campaign!.branches.find((x) => x.id === id)
    if (!b) return
    const shared = this.campaign!.sessions.some((s) => s.branch === id && s.shared)
    const value = { name: b.name, kind: b.kind, order: this.campaign!.branches.indexOf(b) }
    await this.put(shared ? 'party' : 'gm', 'branch', id, value)
    await this.backend.remove(shared ? 'gm' : 'party', 'branch', id)
  }
  private async writeSession(id: string) {
    const s = this.campaign!.sessions.find((x) => x.id === id)
    if (!s) return
    const { id: _, shared, ...value } = s
    await this.put(shared ? 'party' : 'gm', 'session', id, value)
    await this.placePhotos()
  }
  /** A photo is visible to the party once its character is in a shared session. */
  private met = (id: string) => this.campaign!.sessions.some((s) => s.shared && s.party.some((e) => e.id === id && !e.left))
  private async writePhoto(id: string) {
    const p = this.campaign!.photos.find((x) => x.id === id), shared = this.met(id)
    if (p) {
      await this.put(shared ? 'party' : 'gm', 'photo', id, { image: p.image })
      this.update((c) => ({ ...c, photos: c.photos.map((x) => (x.id === id ? { ...x, shared } : x)) }))
    }
    for (const scope of p ? [shared ? 'gm' : 'party'] as const : ['party', 'gm'] as const) await this.backend.remove(scope, 'photo', id)
  }
  private async placePhotos() { for (const p of this.campaign!.photos) if (p.shared !== this.met(p.id)) await this.writePhoto(p.id) }
  /** Leave out the image to take the photo away. */
  setPhoto(id: string, image?: string) {
    this.update((c) => ({ ...c, photos: [...c.photos.filter((x) => x.id !== id), ...(image ? [{ id, image, shared: this.met(id) }] : [])] }))
    this.queue(`photo/${id}`, () => this.writePhoto(id))
  }

  setBranch(b: Branch) {
    this.update((c) => ({ ...c, branches: c.branches.some((x) => x.id === b.id) ? c.branches.map((x) => (x.id === b.id ? b : x)) : [...c.branches, b] }))
    this.queue(`branch/${b.id}`, () => this.writeBranch(b.id), 600)
  }
  setSession(s: Session, delay = 700) {
    const old = this.campaign!.sessions.find((x) => x.id === s.id)
    this.update((c) => ({ ...c, sessions: old ? c.sessions.map((x) => (x.id === s.id ? s : x)) : [...c.sessions, s] }))
    this.queue(`session/${s.id}`, () => this.writeSession(s.id), delay)
  }
  share(id: string, shared: boolean) {
    const s = this.campaign!.sessions.find((x) => x.id === id)!
    const problem = shareProblem(this.campaign!.sessions, s, shared)
    if (problem) throw new Error(problem)
    this.move(s, shared)
  }
  private move(s: Session, shared: boolean) {
    this.update((c) => ({ ...c, sessions: c.sessions.map((x) => (x.id === s.id ? { ...s, shared } : x)) }))
    this.queue(`session/${s.id}`, () => this.writeSession(s.id))
    // Runs after the write, so an interruption leaves a spare copy and never a missing one.
    this.queue(`move/${s.id}`, async () => {
      const now = this.campaign!.sessions.find((x) => x.id === s.id)
      if (!now) return
      await this.writeBranch(s.branch)
      await this.backend.remove(now.shared ? 'gm' : 'party', 'session', s.id)
    })
  }
  removeSession(id: string) {
    const s = this.campaign!.sessions.find((x) => x.id === id)!
    const scenes = this.campaign!.scenes.filter((x) => x.session === id)
    const lastOnBranch = !this.campaign!.sessions.some((x) => x.branch === s.branch && x.id !== id)
    this.update((c) => ({
      ...c, sessions: c.sessions.filter((x) => x.id !== id), notes: c.notes.filter((n) => n.id !== `session.${id}`),
      scenes: c.scenes.filter((x) => x.session !== id), preps: c.preps.filter((x) => x.id !== id), plays: c.plays.filter((x) => x.id !== id), reviews: c.reviews.filter((x) => x.id !== id),
      branches: lastOnBranch ? c.branches.filter((b) => b.id !== s.branch) : c.branches,
    }))
    this.queue(`session/${id}`, async () => {
      for (const scope of ['party', 'gm'] as const) {
        await this.backend.remove(scope, 'session', id)
        if (lastOnBranch) await this.backend.remove(scope, 'branch', s.branch)
      }
      for (const kind of ['session', 'rehearsal', 'before']) await this.backend.remove('gm', 'note', `${kind}.${id}`)
      for (const x of scenes) await this.backend.remove('gm', 'scene', x.id)
      for (const kind of ['prep', 'play'] as const) await this.backend.remove('gm', kind, id)
      await this.placePhotos()
    })
  }
  setNote(n: Note) {
    this.update((c) => ({ ...c, notes: [...c.notes.filter((x) => x.id !== n.id), n] }))
    this.queue(`note/${n.id}`, async () => {
      const now = this.campaign!.notes.find((x) => x.id === n.id)
      if (now) await this.put('gm', 'note', n.id, { body: now.body, fear: now.fear })
    }, 700)
  }
  setScene(s: Scene, delay = 700) {
    this.update((c) => ({ ...c, scenes: [...c.scenes.filter((x) => x.id !== s.id), s] }))
    this.queue(`scene/${s.id}`, async () => { const now = this.campaign!.scenes.find((x) => x.id === s.id); if (now) { const { id, ...value } = now; await this.put('gm', 'scene', id, value) } }, delay)
  }
  removeScene(id: string) {
    this.update((c) => ({ ...c, scenes: c.scenes.filter((x) => x.id !== id) }))
    this.queue(`scene/${id}`, () => this.backend.remove('gm', 'scene', id))
  }
  setPrep(p: Prep) {
    this.update((c) => ({ ...c, preps: [...c.preps.filter((x) => x.id !== p.id), p] }))
    this.queue(`prep/${p.id}`, async () => { const now = this.campaign!.preps.find((x) => x.id === p.id); if (now) { const { id, ...value } = now; await this.put('gm', 'prep', id, value) } }, 700)
  }
  /** Changes with every tap during a game, so it waits a little and saves them together. */
  setPlay(p: Play, delay = 2500) {
    this.update((c) => ({ ...c, plays: [...c.plays.filter((x) => x.id !== p.id), p] }))
    this.queue(`play/${p.id}`, async () => { const now = this.campaign!.plays.find((x) => x.id === p.id); if (now) { const { id, ...value } = now; await this.put('gm', 'play', id, value) } }, delay)
  }
  /** Notes from rehearsing. The version they were made on is its own record, since it's long and only changes when they're handed over. */
  setReview(r: Review, delay = 700) {
    const old = this.campaign!.reviews.find((x) => x.id === r.id)
    this.update((c) => ({ ...c, reviews: [...c.reviews.filter((x) => x.id !== r.id), r] }))
    const now = () => this.campaign!.reviews.find((x) => x.id === r.id)
    // First, so there's always something to go back to by the time the notes say they've been handed over.
    if (old?.before !== r.before) this.queued.delete(`review/${r.id}`)
    if (old?.before !== r.before) this.queue(`before/${r.id}`, async () => { const plan = now()?.before; if (plan) await this.put('gm', 'note', `before.${r.id}`, { body: '', plan }); else await this.backend.remove('gm', 'note', `before.${r.id}`) })
    this.queue(`review/${r.id}`, async () => {
      const x = now()
      if (x && (x.remarks.length || x.before)) await this.put('gm', 'note', `rehearsal.${r.id}`, { body: x.body, remarks: x.remarks, sentAt: x.sentAt })
      else await this.backend.remove('gm', 'note', `rehearsal.${r.id}`)
    }, delay)
  }
  /** Puts a session's scenes and prep back to an earlier version. */
  restorePlan(session: string, plan: Plan) {
    for (const s of this.campaign!.scenes.filter((x) => x.session === session)) if (!plan.scenes.some((x) => x.id === s.id)) this.removeScene(s.id)
    this.setPrep(plan.prep); plan.scenes.forEach((s) => this.setScene(s, 0))
  }
  setInvite(i: Invite) {
    this.update((c) => ({ ...c, invites: [...c.invites.filter((x) => x.id !== i.id), i] }))
    const { id, ...value } = i
    this.queue(`invite/${id}`, () => this.put('gm', 'invite', id, value))
  }
  removeInvite(id: string) {
    this.update((c) => ({ ...c, invites: c.invites.filter((x) => x.id !== id) }))
    this.queue(`invite/${id}`, () => this.backend.remove('gm', 'invite', id))
  }
  apply(changes: Change[], profile?: Profile) {
    for (const c of changes) if (c.kind === 'branch') this.setBranch(c.value)
    for (const c of changes) {
      if (c.kind === 'profile' && profile) this.setProfile({ ...this.campaign!.profile, name: profile.name, pitch: profile.pitch })
      if (c.kind === 'note') this.setNote(c.value)
      if (c.kind === 'scene') this.setScene(c.value)
      if (c.kind === 'prep') this.setPrep(c.value)
      if (c.kind === 'play') this.setPlay(c.value)
      if (c.kind === 'review') this.setReview({ ...c.value, before: this.campaign!.reviews.find((x) => x.id === c.value.id)?.before })
      if (c.kind === 'photo') this.setPhoto(c.value.id, c.value.image)
      if (c.kind === 'session') { this.ensure(c.value); this.move(c.value, c.value.shared) }
    }
  }
  private ensure(s: Session) { if (!this.campaign!.sessions.some((x) => x.id === s.id)) this.setSession(s, 0) }
}

/** Write a whole campaign into an empty backend. */
export async function createCampaign(backend: Backend, c: Campaign) {
  await backend.put('party', 'campaign', 'self', c.profile)
  const store = new CampaignStore(backend)
  store.campaign = { ...c, branches: [], sessions: [], notes: [], invites: [], photos: [], scenes: [], preps: [], plays: [], reviews: [] }
  store.apply([
    ...c.branches.map((value) => ({ kind: 'branch' as const, label: '', detail: '', value })),
    ...c.sessions.map((value) => ({ kind: 'session' as const, label: '', detail: '', value })),
    ...c.notes.map((value) => ({ kind: 'note' as const, label: '', detail: '', value })),
    ...c.scenes.map((value) => ({ kind: 'scene' as const, label: '', detail: '', value })),
    ...c.preps.map((value) => ({ kind: 'prep' as const, label: '', detail: '', value })),
    ...c.plays.map((value) => ({ kind: 'play' as const, label: '', detail: '', value })),
    ...c.reviews.map((value) => ({ kind: 'review' as const, label: '', detail: '', value })),
    ...c.photos.map((value) => ({ kind: 'photo' as const, label: '', detail: '', value })),
  ])
  await store.flush()
  if (store.save === 'failed') throw new Error(store.saveError)
}

export function describeError(e: unknown): string {
  const code = (e as any)?.error ?? '', msg = (e as Error)?.message ?? String(e)
  if (isSignedOut(e)) return 'You’ve been signed out, perhaps from another tab. Sign in again to carry on.'
  if (code === 'SpaceNotFound') return 'This campaign doesn’t exist, or the GM hasn’t added your account to it yet.'
  if (code === 'SpaceDeleted') return 'The GM has deleted this campaign.'
  if (code === 'MethodNotImplemented' || /not implemented|XRPCNotSupported/i.test(code + msg)) return 'Your account’s server doesn’t support atproto spaces yet. Ask whoever runs it to update, or keep the campaign on this device for now.'
  if (/scope/i.test(code + msg)) return 'You signed in before Daggersky needed this permission. Sign out, sign in again, then try once more.'
  if (code === 'RateLimitExceeded') return 'Your account’s server is asking us to slow down. Wait a few minutes and try again.'
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'Couldn’t reach the server. Check your connection and try again.'
  return msg
}
