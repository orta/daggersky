import { OAuthClient, WebcryptoKey } from '@atproto/oauth-client-browser'
import { describe, expect, it } from 'vitest'
import { agentFor, isSignedOut } from '../src/core/session'
import { describeError } from '../src/core/store'

const DID = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', PDS = 'https://pds.example.com'
const newKey = async () => WebcryptoKey.fromKeypair(await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']), crypto.randomUUID())
const json = (v: unknown, status = 200, headers = {}) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json', ...headers } })
const part = (jwt: string, i: number) => JSON.parse(Buffer.from(jwt.split('.')[i], 'base64url').toString())

/** An account server that, like the real one, only takes a token alongside the key it was issued to. */
async function setup() {
  const stored = new Map<string, any>(), keyOf = new Map<string, string>()
  let n = 0
  const fetch = async (input: any, init?: any) => {
    const req = new Request(input, init), path = decodeURIComponent(new URL(req.url).pathname), proof = req.headers.get('dpop')
    if (path === '/.well-known/oauth-authorization-server') return json({
      issuer: PDS, authorization_endpoint: `${PDS}/authorize`, token_endpoint: `${PDS}/token`, revocation_endpoint: `${PDS}/revoke`, pushed_authorization_request_endpoint: `${PDS}/par`, require_pushed_authorization_requests: true,
      client_id_metadata_document_supported: true, dpop_signing_alg_values_supported: ['ES256'], token_endpoint_auth_methods_supported: ['none'], scopes_supported: ['atproto'], response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'], authorization_response_iss_parameter_supported: true,
    })
    if (path === '/.well-known/oauth-protected-resource') return json({ resource: PDS, authorization_servers: [PDS] })
    if (path.startsWith('/did:plc:')) return json({ '@context': ['https://www.w3.org/ns/did/v1'], id: DID, alsoKnownAs: ['at://gm.example.com'], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }] })
    const x = part(proof!, 0).jwk.x
    if (path === '/token') { const t = `t${++n}`; keyOf.set(t, x); return json({ access_token: t, refresh_token: `r${n}`, token_type: 'DPoP', scope: 'atproto', sub: DID, expires_in: 3600 }) }
    if (path === '/revoke') return json({})
    const token = req.headers.get('authorization')!.slice(5)
    return keyOf.get(token) === x ? json({ ok: true }) : json({ error: 'invalid_token' }, 401, { 'WWW-Authenticate': 'DPoP error="invalid_token", error_description="Invalid DPoP key binding"' })
  }
  const store = { get: async (k: string) => stored.get(k), set: async (k: string, v: any) => void stored.set(k, v), del: async (k: string) => void stored.delete(k) }
  const tab = () => new OAuthClient({
    responseMode: 'query', handleResolver: PDS, plcDirectoryUrl: PDS, fetch: fetch as any, safeFetch: fetch as any, stateStore: store as any, sessionStore: store as any,
    clientMetadata: { client_id: 'https://app.example.com/client-metadata.json', redirect_uris: ['https://app.example.com/'], scope: 'atproto', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', application_type: 'web', dpop_bound_access_tokens: true } as any,
    runtimeImplementation: { createKey: newKey, getRandomValues: (k: number) => crypto.getRandomValues(new Uint8Array(k)), digest: async (d: BufferSource, a: { name: string }) => new Uint8Array(await crypto.subtle.digest(a.name.replace('sha', 'SHA-'), d)), requestLock: async (_: string, fn: any) => fn() } as any,
  })
  const signIn = async () => {
    const dpopKey = await newKey(), t = `t${++n}`
    keyOf.set(t, (dpopKey.publicJwk as any).x)
    stored.set(DID, { dpopKey, authMethod: { method: 'none' }, tokenSet: { iss: PDS, sub: DID, aud: PDS, scope: 'atproto', access_token: t, refresh_token: `r${n}`, token_type: 'DPoP', expires_at: new Date(Date.now() + 3600e3).toISOString() } })
  }
  return { stored, tab, signIn }
}

describe('signing in again with other tabs open', () => {
  it('is undone by an old tab, if that tab holds on to its session', async () => {
    const { stored, tab, signIn } = await setup()
    await signIn()
    const old = await tab().restore(DID)
    expect((await old.fetchHandler('/xrpc/a')).status).toBe(200)
    stored.delete(DID); await signIn()
    expect((await old.fetchHandler('/xrpc/a')).status).toBe(401)
    expect(stored.has(DID)).toBe(false) // the library's behaviour that agentFor works around
  })
  it('is picked up by the old tabs', async () => {
    const { stored, tab, signIn } = await setup()
    await signIn()
    const old = agentFor(tab(), DID), other = agentFor(tab(), DID)
    expect((await old.fetchHandler('/xrpc/a')).status).toBe(200)
    stored.delete(DID)
    const e = await old.fetchHandler('/xrpc/a').catch((x) => x)
    expect(isSignedOut(e)).toBe(true)
    expect(describeError(new Error('Unexpected fetchHandler() error: …', { cause: e }))).toMatch(/^You’ve been signed out/)
    await signIn()
    expect((await Promise.all([old, other, old].map((x) => x.fetchHandler('/xrpc/a')))).map((r) => r.status)).toEqual([200, 200, 200])
    expect(stored.has(DID)).toBe(true)
  })
  it('doesn’t mistake losing the connection for being signed out', () => expect(isSignedOut(new TypeError('Load failed'))).toBe(false))
})
