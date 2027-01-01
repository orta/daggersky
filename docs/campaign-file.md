# The campaign file

One JSON document that holds a whole campaign. Export it from "Import or export", change it, and import it again. The site shows what would change and lets you pick which parts to apply.

**It contains GM notes and hidden sessions.** Don't send it to players.

```jsonc
{
  "format": "daggersky.campaign/1",
  "campaign": { "name": "The Drowned Lantern", "pitch": "Shown to players and invitees" },
  "branches": [
    { "id": "main", "name": "Main story", "kind": "main" },
    { "id": "christmas-carol", "name": "A Christmas Carol", "kind": "oneshot" }
  ],
  "sessions": [
    {
      "id": "session-1",
      "branch": "main",
      "parent": "session-0",        // the session before; leave out for the first
      "title": "The Drowned Lantern",
      "status": "played",           // or "planned"
      "playedOn": "2026-12-01",     // optional
      "shared": true,               // false or missing: hidden from the party
      "summary": "Markdown. Players read this.",
      "notes": "Markdown. GM only.",
      "fear": 3,                    // GM only, 0 to 12
      "scenes": [], "prep": {},       // GM only: the plan. See “Scenes”
      "play": {},                     // GM only: how it went at the table. Written by the site
      "rehearsal": { "body": "", "remarks": [{ "id": "a1", "scene": "tavern", "about": "Read aloud", "quote": "…", "text": "Too long." }] },  // GM only, optional
      "party": [
        { "id": "violet", "sheet": { /* a complete sheet */ } },
        { "id": "mags", "left": true }
      ]
    }
  ],
  "campaignNotes": "Markdown. GM only. About the campaign as a whole",  // optional
  "characterNotes": { "violet": "GM only." },
  "photos": { "violet": "data:image/jpeg;base64,…" }  // optional, 192 pixels square. Leave out to keep the ones there
}
```

## Rules

- A session's `party` lists only the characters who changed. Everyone else carries over from `parent`.
- A `sheet` replaces the previous one completely, so always include all of it. Incomplete sheets are refused.
- To fork, add a branch, then a session on it whose `parent` is on another branch.
- A shared session can't follow a hidden one.
- Keep existing ids. New ones use letters, numbers, hyphens and underscores.
- Leaving something out of the file never deletes it.

## Sheets

Use the names printed in the rules: `"class": "Sorcerer"`, `"cards": ["Unleash Chaos"]`. The site works out Evasion, Hit Points, thresholds and so on.

```jsonc
{
  "name": "Violet Voss", "pronouns": "she/her", "player": "Becky", "level": 1,
  "class": "Sorcerer", "subclass": "Elemental Origin", "ancestry": "Faerie", "community": "Loreborne",
  "traits": { "agility": 0, "strength": -1, "finesse": 1, "instinct": 2, "presence": 0, "knowledge": 1 },
  "primary": "Dualstaff", "armor": "Gambeson Armor",
  "inventory": ["A silver pendant"],
  "experiences": [{ "name": "Tactician", "bonus": 2 }],
  "cards": ["Unleash Chaos", "Rune Ward"],
  "features": [],                   // homebrew: [{ "name": "...", "text": "..." }]
  "background": [{ "question": "...", "answer": "..." }],
  "connections": [],
  "marks": { "hp": 0, "stress": 0, "armor": 0, "hope": 2, "handfuls": 1, "bags": 0, "chests": 0 },
  "adjust": {},                     // added to the calculated numbers, e.g. { "evasion": 1 }
  "fixed": {}                       // replaces them, for homebrew: evasion, hp, stress, armor, major, severe
}
```

Background and connections are visible to the whole party once the session is shared. Put secrets in `characterNotes`.

## Scenes

A session's plan is a list of `scenes`, in order, and a `prep` that holds what they share. "Play this session" runs from them, and players never see any of it. Without scenes, it makes one from each heading in the GM notes, reading "(25 min)" in a heading as its time.

Each scene has a `mode`: `story`, `battle` or `rest`. It's how the scene starts, and the GM can switch at the table.

```jsonc
{
  "format": "daggersky.scenes/1",       // for a file of scenes on its own, brought in from the session's page or “Import or export”
  "prep": {
    "secret": "Markdown.",
    "trackers": [{ "id": "trust", "name": "Trust", "max": 6, "note": "What happens as it rises" }],
    "clues": [{ "id": "bell", "text": "The bell was stolen", "find": "Instinct 12, or ask Bess" }],
    "cast": [{ "id": "bess", "name": "Bess", "who": "The landlady", "wants": "To keep the pub", "play": "Brisk and kind", "lines": ["Not in my pub."] }],
    "foes": [{ "id": "thief", "name": "Thief", "type": "Skulk", "difficulty": 12, "major": 5, "severe": 9, "hp": 4, "stress": 3, "attack": 1, "weapon": "Knife, Melee, 1d6+2 physical", "features": [{ "name": "Slip away", "text": "…" }] }],
    "endings": [{ "when": "They let the thief go", "text": "…" }],
    "fixes": [{ "problem": "They miss every clue", "fix": "…" }]
  },
  "scenes": [{
    "id": "tavern", "title": "The tavern", "part": "Act 1", "mode": "story", "minutes": 15, "optional": false,
    "must": "The one thing that has to happen.", "read": "Read aloud.",
    "beats": ["…"], "steer": ["…"],
    "rolls": [{ "what": "Spot the thief", "trait": "Instinct", "difficulty": 12, "then": "Clue: the bell", "fail": "He sees them first" }],
    "trouble": [{ "if": "They start a fight", "then": "Bess steps in" }],
    "moveOn": { "when": "someone asks about the bell", "say": "Outside, it starts to rain." },
    "cast": ["bess"], "clues": ["bell"],
    "hooks": [{ "who": "violet", "text": "…" }],   // a character's id or name
    "foes": [{ "foe": "thief", "count": 2 }], "win": "…", "lose": "…",
    "cut": "What to drop if time is short.", "endings": false, "notes": "Markdown."
  }]
}
```

Only a scene's `title` is needed. Foes whose `type` starts with "Minion" are tracked as a group, and don't need thresholds.

## Editing the raw files

"Edit campaign" works on the stored records themselves, one file each, instead of a single document. Nothing needs importing: a save changes the campaign straight away.

| Path | Holds |
| --- | --- |
| `party/campaign/self` | Name and pitch |
| `party/branch/<id>`, `gm/branch/<id>` | A branch. In `party` once any of its sessions is shared |
| `party/session/<id>`, `gm/session/<id>` | A session. `party` is shared, `gm` is hidden |
| `gm/note/campaign` | GM notes on the whole campaign |
| `gm/note/session.<id>`, `gm/note/character.<id>` | GM notes, and the GM's Fear |
| `gm/scene/<id>` | A scene, as above, with the `session` it's in and its `order`, counted from 0 |
| `gm/prep/<session id>` | What that session's scenes share |
| `gm/play/<session id>` | The record of playing it, written by the site |
| `gm/note/rehearsal.<session id>` | Notes left while rehearsing: `remarks`, each with `text`, the `scene`, what it's `about`, a `quote` and a `reply`, and a `body` that sums up the revision |
| `gm/invite/<id>` | An invite |

Photos of the characters aren't listed here, since they're long and not much use as text. Players can read everything under `party`. A session has the same fields as above, without `id`, `shared`, `notes` and `fear`: the path and the note file hold those.

Changes are an object of paths and contents. Files left out aren't touched, and `null` deletes one. This shares a hidden session:

```jsonc
{
  "party/session/session-2": { /* everything from gm/session/session-2 */ },
  "gm/session/session-2": null
}
```

While the page is open, scripts can use the same thing:

```js
await daggersky.list()                    // [{ path, about }]
await daggersky.read('party/session')     // files at or under a path, or all of them
await daggersky.write({ 'gm/note/session.session-1': { body: '...', fear: 3 } })
// { saved, deleted, unchanged, undo }: write `undo` to put things back
```

A write is checked before any of it is saved. It's refused if a file has changed since it was read, if the site would drop or alter something in it, or if the campaign would stop making sense. The error lists everything that's wrong.
