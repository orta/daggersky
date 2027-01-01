import { useEffect, useState } from 'preact/hooks'
import { myCampaigns, type Account } from '../core/atproto'
import { CONTEXT_FILE, contextFile } from '../core/context'
import { campaignPath, siteLink } from './App'
import { CopyButton, Problem, saveFile, useTask } from './bits'

/** A file to add to a Claude project, so every chat there knows how to find and change the campaigns kept here. */
export function ClaudePage({ account }: { account: Account | null }) {
  const [list, setList] = useState<{ name: string; link: string }[]>()
  const t = useTask()
  useEffect(() => {
    setList(account ? undefined : [])
    // Only campaigns they run: nobody else's can be edited, and ones kept in this browser can't be reached from another.
    if (account) t.run(async () => { try { setList((await myCampaigns(account)).filter((c) => c.mine && c.found).map((c) => ({ name: c.name, link: siteLink(campaignPath(c.did, c.key)) }))) } catch (e) { setList([]); throw e } })
  }, [account])
  const text = list && contextFile(siteLink(''), list, new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))

  return <main class="narrow wide claude">
    <h1>Use Daggersky with Claude</h1>
    <p>Add <strong>{CONTEXT_FILE}</strong> to a Claude project, and every chat in it will know where your campaigns are, how the files are written, and which things to keep from your players.</p>
    {!text ? <p role="status">Looking for your campaigns…</p> : <>
      <div class="actions"><button class="primary" onClick={() => saveFile(CONTEXT_FILE, text, 'text/markdown')}>Download {CONTEXT_FILE}</button><CopyButton text={text} label="Copy it" /></div>
      {account ? <p>{list!.length ? <>It links to {list!.map((c, i) => <>{i > 0 && (i === list!.length - 1 ? ' and ' : ', ')}<strong>{c.name}</strong></>)}.</> : 'You don’t run any campaigns from this account yet, so it doesn’t link to one.'}</p>
        : <p><a href="#/">Sign in</a> first if you want it to link to your campaigns. Ones kept only in this browser aren’t included, because Claude can’t reach them.</p>}
      <Problem text={t.error} />
      <section>
        <h3>Set it up</h3>
        <ol class="rules">
          <li>Open your project in Claude. Beside <strong>Context</strong>, choose <strong>Add</strong>, and add the file.</li>
          <li>Start a chat and ask for something, like “Read my campaign and tell me what we left unresolved”.</li>
          <li>Claude needs a browser that’s signed in to Daggersky: the one in the Claude app, or Chrome with the Claude extension. It’ll stop at the sign-in so you can do that part.</li>
        </ol>
        <p class="hint">The file says where things are, not what’s in them, so your secrets stay in the campaign. Make it again when you start a new campaign.</p>
      </section>
      <section><h3>What’s in it</h3><pre class="json" tabIndex={0} aria-label={CONTEXT_FILE}>{text}</pre></section>
    </>}
  </main>
}
