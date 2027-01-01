import { isExpectedSessionError, OAuthClient, type OAuthSession } from '@atproto/oauth-client-browser'

/** The sign-in has gone: signed out here or in another tab, or ended by the account's server. */
export class SignedOut extends Error {
  error = 'SignedOut'
  constructor(cause?: unknown) { super('You’ve been signed out.', { cause }) }
}
export const isSignedOut = (e: unknown): boolean => { for (let x: any = e, i = 0; x && i < 8; x = x.cause, i++) if (x.error === 'SignedOut' || isExpectedSessionError(x)) return true; return false }

/**
 * Makes requests with whatever sign-in is current.
 *
 * An OAuthSession keeps the key it started with but reads its token from storage every time. So a tab left open while
 * you sign out and in elsewhere sends the new token with its old key. The server refuses that, and the library then
 * deletes the new sign-in for every tab. Starting from storage each time keeps the two together.
 */
export function agentFor(client: OAuthClient, did: OAuthSession['did']): Pick<OAuthSession, 'did' | 'fetchHandler'> {
  // Not the browser client's own restore(), which also changes the account the next tab opens with.
  const current = async () => { try { return await OAuthClient.prototype.restore.call(client, did) } catch (e) { throw isExpectedSessionError(e) ? new SignedOut(e) : e } }
  return {
    did,
    async fetchHandler(url, init) {
      const res = await (await current()).fetchHandler(url, init)
      if (res.status === 401) await current() // says so if that was the end of the sign-in
      return res
    },
  }
}
