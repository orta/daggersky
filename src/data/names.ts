// Made up for this site. A first name comes from the ancestry, and what follows it from the community or the class.
const words = (s: string) => s.trim().split(/\s*,\s*/)
const table = (o: Record<string, string>): Record<string, string[]> => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, words(v)]))

export const FIRST = table({
  Clank: 'Tock, Brindle-9, Cogwin, Ratchet, Unit Plum, Pivot, Solder, Tamper, Quill-4, Gasket, Ferrule, Whirr, Spindle, Oh-Seven',
  Drakona: 'Ssarith, Vharok, Emberlyn, Korrax, Azhira, Drethen, Ignara, Skorvane, Rhazul, Cindrith, Torvax, Ysskara, Ashkel, Vermira',
  Dwarf: 'Borda, Hilgrun, Dorrek, Magna, Thrain, Ketta, Ulfgar, Brunna, Gorrim, Hesta, Oddvar, Runa, Stigg, Tovi',
  Elf: 'Aelith, Ilvaren, Saelwyn, Thessiel, Caerin, Lioriel, Naevys, Orithan, Sylvar, Faelan, Mirethil, Elowen, Yrsael, Vaelis',
  Faerie: 'Pip, Thistle, Zinnia, Flit, Dewdrop, Bramblewick, Tansy, Gossamer, Nix, Petal, Skimmer, Foxglove, Wisp, Lacewing',
  Faun: 'Briar, Tamsin, Hollis, Pannick, Clover, Rusk, Syrinn, Fennimore, Bracken, Merrit, Olian, Juno, Hazelhoof, Corrin',
  Firbolg: 'Oona, Brannock, Eithne, Morlo, Tadhgan, Sorrel, Una, Gorse, Maeven, Dunmore, Rowan, Caolan, Bryna, Aldous',
  Fungril: 'Morel, Sporren, Chantrelle, Enoki, Puff, Mycela, Oyster, Inkcap, Truffaut, Velvet, Russula, Shii, Lichen, Portabel',
  Galapa: 'Tarn, Ollowan, Moss, Shelby, Umara, Great Ponder, Lagoona, Testo, Brackwater, Domm, Sedge, Marrow, Hallow, Plodwin',
  Giant: 'Uldra, Bromm, Hroth, Magda, Skaldi, Torga, Jorund, Boulder, Ysolde, Grund, Halla, Oskar, Vast Imre, Thurza',
  Goblin: 'Snik, Mab, Grizzet, Pockets, Zib, Rattle, Nackle, Tibbs, Skree, Mugwort, Jinx, Fidget, Oglet, Bix',
  Halfling: 'Posy, Merrin, Tobias, Dilly, Wilbur, Nettie, Perrin, Marigold, Odo, Bettan, Cobb, Rosalind, Filbert, Junie',
  Human: 'Mara, Edric, Anselm, Ysabel, Tomas, Corin, Adela, Jory, Linnet, Rafe, Noor, Sunniva, Idris, Wren',
  Infernis: 'Malachai, Vesper, Lilura, Cassivar, Ember, Morrigan, Sable, Azrael, Ravenna, Zephon, Requiem, Dusk, Ozias, Belladonna',
  Katari: 'Mishka, Purrcell, Saffira, Tawny, Rashid, Velvetine, Sima-Lu, Ocelle, Prowl, Nimra, Jasper, Sphynx, Amberly, Cass',
  Orc: 'Grosha, Urzog, Maug, Shelka, Brakk, Rogda, Thokk, Yazgra, Durgan, Ushka, Morgash, Borgakh, Karn, Zugra',
  Ribbet: 'Blip, Croaker, Lilypad, Gulliver, Bogwin, Paddle, Plop, Marsha, Tadwick, Gribble, Puddle, Natterly, Skip, Reed',
  Simiah: 'Koba, Tumble, Jambi, Mandrel, Sunny, Kipu, Lemura, Zuri, Banyan, Tikko, Marmo, Ravi, Swing, Anjara',
})
export const SURNAMES = table({
  Highborne: 'Valcourt, Aurelian, de Montclair, Silverhall, Ashworth, Everhart, Goldmere, Beaumont, Starling, Penhallow',
  Loreborne: 'Inkwell, Pagewright, Scrivener, Candlewick, Archivar, Marginalis, Quillon, Folio, Lampwright, Vellum',
  Orderborne: 'Oathkeep, Trueward, Steadfast, Vowsworn, Justice, Lawson, Bellwether, Aegis, Plumb, Devotion',
  Ridgeborne: 'Highcairn, Stonebrow, Snowmantle, Cragfall, Eagleton, Scree, Coldpeak, Goatherd, Ironpass, Thinair',
  Seaborne: 'Saltwind, Stormsail, Tidewell, Anchor, Driftwood, Kelpie, Harbourne, Gullane, Brine, Longshore',
  Slyborne: 'Quickfinger, Lackpenny, No-Name, Shade, Falsetooth, Backalley, Softstep, Locke, Maskwell, Crowe',
  Underborne: 'Deepdelve, Lanternlow, Mirefoot, Gloam, Darkwater, Underhallow, Tunnelwright, Pitch, Blindfish, Coalsong',
  Wanderborne: 'Farstride, Manyroads, Dustcoat, Wayfarer, Milestone, Tumbleweed, Cartwright, Nomadi, Lastcamp, Roam',
  Wildborne: 'Greenbough, Antlerwood, Mossback, Fernhollow, Wolfsong, Thicket, Barkskin, Rainleaf, Honeybriar, Oakheart',
})
export const EPITHETS = table({
  Bard: 'Silvertongue, the Encore, Half-a-Song, the Loud, Goldenthroat, of the Last Verse',
  Druid: 'the Rooted, Who Speaks to Crows, Mudhands, the Evergreen, Stormcaller, the Untamed',
  Guardian: 'the Wall, Last-Standing, the Unmoved, Shieldbreaker, the Patient, Ironside',
  Ranger: 'the Trackless, Hawkeye, One-Arrow, the Quiet, Longshadow, Who Never Gets Lost',
  Rogue: 'the Unseen, Nobody-in-Particular, Two-Knives, the Borrower, Light-of-Foot, the Alibi',
  Seraph: 'the Radiant, Dawnbringer, the Answered, Hallowhand, the Merciful, Brightwing',
  Sorcerer: 'the Spark, Wildfire, Born-in-Thunder, the Unstable, Stardust, the Gifted',
  Warrior: 'the Blade, Twice-Scarred, the Undefeated, Bloodless, Who Stood Alone, the Whetstone',
  Wizard: 'the Well-Read, Who Asked Why, the Footnote, Owl-Eyed, the Learned, Burnt-Sleeves',
})

const pick = <T,>(list: T[], random: () => number) => list[Math.floor(random() * list.length)]

/** Names that suit this character, turn about from where they grew up and what they do. */
export function suggestNames(who: { class?: string; ancestry?: string; ancestry2?: string; community?: string }, count = 6, random: () => number = Math.random): string[] {
  const first = [...(FIRST[who.ancestry ?? ''] ?? []), ...(FIRST[who.ancestry2 ?? ''] ?? [])]
  const firsts = first.length ? first : Object.values(FIRST).flat()
  const lasts = [SURNAMES[who.community ?? ''], EPITHETS[who.class ?? '']].filter(Boolean)
  const used = new Set<string>(), out: string[] = []
  while (out.length < count) {
    const a = pick(firsts, random), b = lasts.length ? pick(lasts[out.length % lasts.length], random) : ''
    if (used.has(a) || (b && used.has(b))) continue
    used.add(a); used.add(b)
    out.push(b ? `${a} ${b}` : a)
  }
  return out
}
