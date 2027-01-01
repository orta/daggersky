# Daggersky

A site for running Daggerheart campaigns. It's a static site, so GitHub Pages can host it. Campaigns are saved in each GM's own [atproto](https://atproto.com) account using [spaces](https://atproto.com/guides/spaces-data), atproto's support for non-public data. There is no server or database to run.

## How it works

**A campaign's history works like git.** Each session points at the one before it and stores only the character sheets that changed. Forking a one-off starts from the party as they were at the end of that session, and nothing that happens there affects the main story. A character can be brought back into the main story by hand.

**Each campaign is two spaces in the GM's account:**

| Space | Holds | Who can read it |
| --- | --- | --- |
| `io.orta.daggersky.party` | Shared sessions, characters, the campaign name | The GM and players they've added |
| `io.orta.daggersky.gmscreen` | GM notes, Fear, hidden sessions, invites | The GM and any co-GMs |

Sharing a session moves it from the second space to the first. The GM's server enforces who can read each space, so hidden things are never sent to a player's browser.

**Invites need no account.** An invite link opens a character wizard. The finished character comes back as another link, which the GM opens to add it. Both links carry their contents after the `#`, which browsers don't send to servers.

**An AI agent can edit a campaign directly.** "Edit campaign" shows the GM every record as a raw JSON file. An agent with a browser, such as the one in the Claude app, can read and change them there. "Copy instructions for an agent" gives you a message to start it off. "Use your campaigns with Claude", on the home page, makes `daggersky-context.md` for a Claude project, covering all of them. See [docs/campaign-file.md](docs/campaign-file.md#editing-the-raw-files).

## Publish it

1. Push this folder to a GitHub repository, on a branch called `main`.
2. In the repository, go to Settings, then Pages, and set the source to "GitHub Actions".
3. Run the "Publish to GitHub Pages" workflow, or push again.

The workflow works out the site's address and writes `client-metadata.json`, which is how atproto identifies the app at sign-in. If the address changes, people need to sign in again, but their campaigns are unaffected.

**Before anyone saves a real campaign,** check `src/config.ts`. `NS` is the namespace for every record, and should be a domain you control, reversed. Campaigns saved under one namespace can't be seen under another.

## Work on it

```
yarn install
yarn dev         # http://127.0.0.1:5173 (use this address: sign-in won't work on localhost)
yarn test
```

- `src/core` has no interface code: the history, rules, file formats and storage.
- `src/ui` is the interface, in Preact.
- `lexicons` describes the records. They aren't published anywhere yet, and the app doesn't need them to be.
- `docs/campaign-file.md` describes the import and export format, for people and AI assistants.
- `yarn srd ../daggerheart-srd` rebuilds the rules data.

## Good to know

- Spaces went into public beta on 1 December 2026. An account's server has to support them, and the protocol could still change. Export campaigns you care about.
- Space data is access-controlled, not encrypted. Whoever runs the GM's server could read it.
- Someone you remove can keep reading from a page they already have open for up to an hour.
- Only the GM can edit. If the GM has a campaign open in two places, each catches up within 30 seconds, and the last save of a session wins. "Edit campaign" is stricter: it won't replace a file that has changed since it was read.
- The wizard makes level 1 characters. Its Express switch asks only for a class, ancestry, community, traits and name, and fills in the rest from `src/core/express.ts`. After that, the GM changes the sheet by hand.

## Licence and credits

This product includes materials from the Daggerheart System Reference Document 1.0, © Critical Role, LLC, under the terms of the Darrington Press Community Gaming (DPCGL) License. More information is at https://www.daggerheart.com. The text was converted to JSON from [seansbox/daggerheart-srd](https://github.com/seansbox/daggerheart-srd). Only its format and structure were changed. This project is not affiliated with, endorsed or sponsored by Critical Role or Darrington Press.
