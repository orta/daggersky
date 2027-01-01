import { useEffect, useState } from 'preact/hooks'
import { APP_NAME } from '../config'
import { resume, signOut, type Account } from '../core/atproto'
import { describeError } from '../core/store'
import { AddCharacter } from './AddCharacter'
import { CampaignPage } from './CampaignPage'
import { ClaudePage } from './Claude'
import { Home, SignIn } from './Home'
import { Wizard } from './Wizard'

const readRoute = () => location.hash.replace(/^#\/?/, '').split('/').map((p) => { try { return decodeURIComponent(p) } catch { return p } })
export const go = (path: string) => { location.hash = path }
export const campaignPath = (did: string, key: string, session?: string, character?: string) =>
  `#/c/${did}/${key}${session ? `/s/${session}` : ''}${character ? `/p/${character}` : ''}`
export const siteLink = (hash: string) => location.origin + location.pathname + hash

const EXPRESS = 'daggersky:express'

export function App() {
  const [route, setRoute] = useState(readRoute)
  const [account, setAccount] = useState<Account | null>()
  const [error, setError] = useState('')
  const [express, setExpress] = useState(() => { try { return localStorage.getItem(EXPRESS) === 'on' } catch { return false } })

  useEffect(() => {
    resume().then((r) => {
      if (r?.returnTo?.startsWith('#/')) history.replaceState(null, '', r.returnTo)
      setRoute(readRoute())
      setAccount(r?.account ?? null)
    }).catch((e) => {
      console.error(e)
      if (!location.hash.startsWith('#/')) history.replaceState(null, '', location.pathname + '#/')
      setRoute(readRoute()); setAccount(null)
      if (!/access_denied/.test(String(e?.params ?? e?.message))) setError(`Signing in didn’t work. ${describeError(e)}`)
    })
    const on = () => { setRoute(readRoute()); scrollTo(0, 0) }
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])

  const [page, a, b, ...rest] = route
  let body
  if (page === 'invite' && a) body = <Wizard key={a} link={a} express={express} />
  else if (account === undefined && !(page === 'c' && a === 'local')) body = <p class="loading" role="status">Opening…</p>
  else if (page === 'claude') body = <ClaudePage account={account ?? null} />
  else if (page === 'add' && a) body = <AddCharacter key={a} link={a} account={account ?? null} />
  else if (page === 'c' && a && b) {
    body = a === 'local' || account
      ? <CampaignPage key={`${a}/${b}/${account?.did}`} did={a} campaignKey={b} account={account ?? null} session={rest[0] === 's' ? rest[1] : undefined} character={rest[2] === 'p' ? rest[3] : undefined} play={rest[0] === 's' && rest[2] === 'play'} rehearse={rest[0] === 's' && rest[2] === 'rehearse'} edit={rest[0] === 'edit' ? rest.slice(1).join('/') : undefined} />
      : <main class="narrow"><h1>Sign in to open this campaign</h1><p>Use the account your GM added to the party.</p><SignIn /></main>
  } else body = <Home account={account ?? null} />

  // Running a session takes the whole screen.
  if (page === 'c' && rest[0] === 's' && (rest[2] === 'play' || rest[2] === 'rehearse') && (a === 'local' || account)) return <>{body}</>

  return (
    <>
      <header class="top">
        <a class="brand" href="#/"><svg viewBox="0 0 16 26" aria-hidden="true"><path d="M8 0l2.600 9.200L16 11l-5.400 1.800L8 26l-2.600-13.200L0 11l5.400-1.800z" /></svg>{APP_NAME}</a>
        {page === 'invite' && <label class="express"><input type="checkbox" role="switch" checked={express} onChange={(e) => { const on = e.currentTarget.checked; setExpress(on); try { localStorage.setItem(EXPRESS, on ? 'on' : 'off') } catch {} }} />Express</label>}
        {(page === 'c' || page === 'claude') && <a class="home-link" href="#/">Your campaigns</a>}
        {account && <span class="who"><span>@{account.handle}</span> <button type="button" class="plain" title={`Signed in as @${account.handle}`} onClick={async () => { await signOut(account).catch(() => {}); setAccount(null); go('/') }}>Sign out</button></span>}
      </header>
      {error && <p class="problem banner" role="alert">{error}</p>}
      {body}
      <footer>
        <p>Includes material from the Daggerheart System Reference Document 1.0, © Critical Role, LLC, under the Darrington Press Community Gaming (DPCGL) License. More at <a href="https://www.daggerheart.com">daggerheart.com</a>. Not affiliated with or endorsed by Critical Role or Darrington Press.</p>
      </footer>
    </>
  )
}
