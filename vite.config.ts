import { defineConfig, type Plugin } from 'vite'
import { clientMetadata } from './src/config.ts'

// The public address of the site, e.g. https://you.github.io/daggersky/. The Pages workflow sets
// it. Sign-in depends on it: atproto identifies an app by the address of its metadata file.
const site = process.env.SITE_URL ? process.env.SITE_URL.replace(/\/*$/, '/') : undefined

const metadataFile = (): Plugin => ({
  name: 'client-metadata',
  // Scripts only ever come from this site. Requests can go to any https server, since every
  // account's data lives on its own.
  transformIndexHtml: { order: 'post', handler: (html, ctx) => ctx.server ? html : html.replace('<meta charset="utf-8" />', `$&
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self' https:; base-uri 'none'; form-action 'none'" />`) },
  generateBundle() {
    if (!site) return this.warn('SITE_URL is not set, so signing in will only work on 127.0.0.1.')
    this.emitFile({
      type: 'asset', fileName: 'client-metadata.json',
      source: JSON.stringify(clientMetadata(site), null, 2),
    })
  },
})

export default defineConfig({
  base: site ? new URL(site).pathname : '/',
  plugins: [metadataFile()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
})
