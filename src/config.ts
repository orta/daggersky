// Everything a fork might want to change lives here.
export const APP_NAME = 'Daggersky'

// The namespace for every record this app writes. Changing it after people have
// saved campaigns makes the old ones invisible to the app, so settle it early.
export const NS = 'io.orta.daggersky'

export const PARTY_SPACE = `${NS}.party`
export const GM_SPACE = `${NS}.gmscreen`

export const COLLECTIONS = ['campaign', 'branch', 'session', 'note', 'invite', 'photo', 'scene', 'prep', 'play', 'seat'] as const
export type Collection = (typeof COLLECTIONS)[number]
export const nsid = (c: Collection) => `${NS}.${c}` as `${string}.${string}.${string}`

const own = 'action=read&action=create&action=update&action=delete&manage=create&manage=update&manage=delete'
const cols = (...c: Collection[]) => c.map((x) => `collection=${nsid(x)}`).join('&')

/** The narrowest set of permissions that works. None of it touches posts, follows or messages. */
export const SCOPE = [
  'atproto',
  // Your own campaigns: read, write, and choose who's in the group.
  `space:${PARTY_SPACE}?${cols('campaign', 'branch', 'session', 'photo')}&${own}`,
  `space:${GM_SPACE}?${cols('campaign', 'branch', 'session', 'note', 'invite', 'photo', 'scene', 'prep', 'play')}&${own}`,
  // Campaigns you've been invited to: read them, and remember that you're in them.
  `space:${PARTY_SPACE}?authority=*&${cols('seat')}&action=read&action=create&action=update&action=delete`,
  // If someone makes you a co-GM: read their notes, never change them.
  `space:${GM_SPACE}?authority=*&${cols('seat')}&action=read`,
].join(' ')

/** Used to turn a handle into an account. Point this elsewhere to avoid Bluesky's servers. */
export const HANDLE_RESOLVER: string = import.meta.env?.VITE_HANDLE_RESOLVER ?? 'https://public.api.bsky.app'
export const PLC_URL: string = import.meta.env?.VITE_PLC_URL ?? 'https://plc.directory'
export const IS_TEST_NETWORK = Boolean(import.meta.env?.VITE_PLC_URL)

/** What we tell people's servers about this app. `site` is its public address, ending in a slash. */
export const clientMetadata = (site: string) => ({
  client_id: `${site}client-metadata.json`, client_name: APP_NAME, client_uri: site, redirect_uris: [site], scope: SCOPE,
  grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none',
  application_type: 'web', dpop_bound_access_tokens: true,
})
