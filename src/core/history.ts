import type { Branch, Campaign, PartyEntry, Session, Sheet } from './model'

/** The session and everything before it, oldest first. */
export function lineage(sessions: Session[], id: string): Session[] {
  const byId = new Map(sessions.map((s) => [s.id, s]))
  const out: Session[] = []
  const seen = new Set<string>()
  for (let s = byId.get(id); s && !seen.has(s.id); s = s.parent ? byId.get(s.parent) : undefined) {
    seen.add(s.id)
    out.unshift(s)
  }
  return out
}

export interface Member { id: string; sheet: Sheet; changedIn: string }

/** The party as it stood at the end of a session: the latest sheet for each character along its lineage. */
export function partyAt(sessions: Session[], id: string): Member[] {
  const party = new Map<string, Member>()
  for (const s of lineage(sessions, id))
    for (const e of s.party) {
      if (e.left) party.delete(e.id)
      else if (e.sheet) party.set(e.id, { id: e.id, sheet: e.sheet, changedIn: s.id })
    }
  return [...party.values()]
}

/** Sessions on a branch, in play order. */
export function branchSessions(sessions: Session[], branch: string): Session[] {
  const own = sessions.filter((s) => s.branch === branch)
  const ids = new Set(own.map((s) => s.id))
  const out: Session[] = []
  const seen = new Set<string>()
  const walk = (s: Session) => {
    if (seen.has(s.id)) return
    seen.add(s.id)
    out.push(s)
    own.filter((n) => n.parent === s.id).forEach(walk)
  }
  own.filter((s) => !s.parent || !ids.has(s.parent)).forEach(walk)
  return out
}

export const headOf = (sessions: Session[], branch: string) => branchSessions(sessions, branch).at(-1)
export const childrenOf = (sessions: Session[], id: string) => sessions.filter((s) => s.parent === id)
export const mainBranches = (c: Campaign) => c.branches.filter((b) => b.kind === 'main')

/** Record a changed sheet in a session. */
export const withSheet = (s: Session, id: string, sheet: Sheet): Session => ({ ...s, party: [...s.party.filter((e) => e.id !== id), { id, sheet }] })
/** Take a character out from this session on. If they first appeared here, nothing is left behind. */
export function withoutCharacter(sessions: Session[], s: Session, id: string): Session {
  const rest: PartyEntry[] = s.party.filter((e) => e.id !== id)
  const wasHere = s.parent ? partyAt(sessions, s.parent).some((m) => m.id === id) : false
  return { ...s, party: wasHere ? [...rest, { id, left: true }] : rest }
}

/** Why a session can't be shared or hidden, or undefined if it can. */
export function shareProblem(sessions: Session[], s: Session, share: boolean): string | undefined {
  if (share) {
    const hidden = lineage(sessions, s.id).filter((x) => x.id !== s.id && !x.shared)
    if (hidden.length) return `Share “${hidden[0].title}” first. The party needs the sessions before this one to follow it.`
  } else {
    const later = childrenOf(sessions, s.id).find((x) => x.shared)
    if (later) return `“${later.title}” follows on from this and is shared. Hide that one first.`
  }
}

export interface Row { session: Session; branch: Branch; lane: number; parentRow?: number; number: number }

/** Rows for the chart: a main line runs straight down, and forks sit beside the session they left from. */
export function chartRows(c: Campaign): Row[] {
  const rows: Row[] = []
  const at = new Map<string, number>()
  const branchOf = new Map(c.branches.map((b) => [b.id, b]))
  const done = new Set<string>()
  const walk = (branch: Branch, lane: number, start: number) => {
    if (done.has(branch.id)) return
    done.add(branch.id)
    branchSessions(c.sessions, branch.id).forEach((session, i) => {
      at.set(session.id, rows.length)
      rows.push({ session, branch, lane, number: start + i, parentRow: session.parent ? at.get(session.parent) : undefined })
      for (const fork of childrenOf(c.sessions, session.id))
        if (fork.branch !== branch.id && branchOf.has(fork.branch)) walk(branchOf.get(fork.branch)!, lane + 1, 1)
    })
  }
  const isRoot = (b: Branch) => branchSessions(c.sessions, b.id).every((s, i) => i > 0 || !s.parent)
  c.branches.filter(isRoot).forEach((b) => walk(b, 0, 0))
  c.branches.forEach((b) => walk(b, 0, 0)) // anything orphaned still shows up
  return rows
}

/** Problems that would stop a campaign making sense. Used on anything imported. */
export function findProblems(c: Campaign): string[] {
  const out: string[] = []
  const branches = new Set(c.branches.map((b) => b.id))
  const byId = new Map(c.sessions.map((s) => [s.id, s]))
  if (byId.size !== c.sessions.length) out.push('Two sessions have the same id.')
  for (const s of c.sessions) {
    if (!branches.has(s.branch)) out.push(`“${s.title}” is on a branch that isn't in the file (${s.branch}).`)
    if (s.parent && !byId.has(s.parent)) out.push(`“${s.title}” follows a session that isn't in the file (${s.parent}).`)
    const seen = new Set<string>()
    for (let x: Session | undefined = s; x; x = x.parent ? byId.get(x.parent) : undefined) {
      if (seen.has(x.id)) { out.push(`“${s.title}” follows on from itself.`); break }
      seen.add(x.id)
    }
    if (s.shared && s.parent && byId.get(s.parent)?.shared === false)
      out.push(`“${s.title}” is shared, but the session before it isn't.`)
    const siblings = c.sessions.filter((x) => x.branch === s.branch && x.parent === s.parent && x.id !== s.id)
    if (siblings.length && siblings[0].id > s.id) out.push(`“${s.title}” and “${siblings[0].title}” are on the same branch but both come next. Put one on its own branch.`)
  }
  return out
}
