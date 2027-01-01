// Ideas for Experiences, written for this site. Each line is the Experience, then what it would help with.
// Something that happened comes from the community, and something they'd say comes from the class. Express uses the first of each.
export interface Idea { text: string; helps: string }
const ideas = (o: Record<string, string>, quote = false): Record<string, Idea[]> =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.trim().split('\n').map((l) => { const [text, helps] = l.split('|').map((x) => x.trim()); return { text: quote ? `“${text}”` : text, helps } })]))

export const EVENTS = ideas({
  Highborne: `
    Walked out of my own engagement feast | make a scene, slip away or stand up to family
    Spent a winter as a royal hostage | read a court, hide your feelings or wait out a captor
    Lost the family fortune at cards | bluff, spot a cheat or talk to creditors
    Fought a duel over a poem | handle a blade, an insult or a love letter
    Sat through a hundred state dinners | remember names, make small talk or notice poison
    Was painted as a saint by mistake | pose, play a part or keep a straight face`,
  Loreborne: `
    Got locked in the archive for a week | find a book, work in the dark or keep yourself company
    Was expelled for asking the wrong question | argue, dig up a secret or face down a scholar
    Saved one book from the fire | keep your head in danger, know a rare text or carry something precious
    Copied out a forbidden map | find the way, forge a document or recognise a ruin
    Lost a debate to a ghost | deal with the dead, think fast or admit you’re wrong
    Translated a letter I shouldn’t have read | crack a code, keep a secret or handle languages`,
  Orderborne: `
    Took a vow of silence for a year | go unheard, sign to a friend or listen closely
    Turned in my own teacher | face a hard truth, spot corruption or stand alone
    Kept watch the night the gate fell | stay awake, raise an alarm or hold a door
    Walked the pilgrim road barefoot | endure pain, travel far or talk about faith
    Broke my oath to save a stranger | bend a rule, ask forgiveness or protect someone
    Carried the banner at a lost battle | rally people, be seen or retreat in good order`,
  Ridgeborne: `
    Survived three days under an avalanche | stay calm, save your strength or dig your way out
    Carried my sister down the mountain | bear a load, climb or refuse to give up
    Wintered alone in the high pass | keep warm, ration food or sit with silence
    Chased a goat off a cliff and lived | fall well, move on bad ground or laugh it off
    Rang the bell for the rockslide | sense danger, warn people or make yourself heard
    Guided a caravan through a blizzard | lead, find the way or read the weather`,
  Seaborne: `
    Survived the wreck of the Merry Widow | swim, keep calm or make do with scraps
    Was marooned for lying to the captain | forage, signal for help or come clean
    Outran a storm with half a sail | handle a boat, read the weather or improvise a repair
    Won a parrot and a grudge in one night | gamble, handle animals or spot an old enemy
    Pulled something strange up in the nets | handle the uncanny, work with rope or keep a secret
    Jumped ship in a port I couldn’t name | start over, get by in a strange town or lie low`,
  Slyborne: `
    Took the fall for the whole crew | keep quiet, survive a cell or call in a favour
    Robbed the same house twice | get in, get out or remember a floor plan
    Sold a noble their own horse | tell a lie, haggle or judge a mark
    Grew up in the tunnels under the market | find a back way, go unnoticed or know who sells what
    Was left behind on my last job | escape, improvise or tell who can’t be trusted
    Spent a month pretending to be a priest | wear a disguise, comfort people or recite scripture`,
  Underborne: `
    Dug my way out of a cave-in | judge stone, keep calm or work in the dark
    Followed a light that wasn’t a lantern | sense a trap, deal with the uncanny or find the way back
    Saw the sky for the first time at twenty | notice what others miss, feel wonder or cope with heights
    Made a truce with something in the deep | bargain, stay brave or talk to monsters
    Lost the map and led us home anyway | find the way, sound sure of yourself or trust your hands
    Kept the last lamp lit | ration supplies, lift spirits or mend something small`,
  Wanderborne: `
    Buried a friend beside a nameless road | grieve, comfort someone or remember a place
    Drove the last wagon out of the flood | handle animals, act fast or leave things behind
    Was adopted by a travelling circus | perform, tumble or win over a crowd
    Traded my boots for a story | haggle, recall a legend or walk a long way
    Slept in the same bed for a year, once | settle in, talk to townsfolk or miss someone
    Crossed the desert on a bad bet | endure heat, find water or take a risk`,
  Wildborne: `
    Was raised for a season by wolves | follow a scent, live off the land or earn a beast’s trust
    Watched the old grove burn | face fire, hold a grudge or help things grow
    Hid from the hunters in a hollow tree | keep still, hide or tell who’s following
    Ate the wrong mushroom and met a god | know plants, handle visions or talk about spirits
    Guarded a nest until it hatched | be patient, look after something small or stand your ground
    Got lost and didn’t want to be found | cover your tracks, be alone or find shelter`,
})

export const QUOTES = ideas({
  Bard: `
    I’ve played rougher crowds | face a hostile room, buy time or shrug off an insult
    Let me do the talking | charm a guard, settle a row or tell a lie
    That reminds me of a song | recall a legend, lift spirits or hide a message
    Everyone’s looking at me, so go | cause a distraction or cover a friend
    I never forget a face | spot an old friend, a liar or a disguise
    Trust me, I’ve done this on stage | fake a skill, a fall or a tearful goodbye`,
  Druid: `
    The trees disagree | sense danger, read the land or doubt a story
    It’s only frightened | calm a beast, a child or a cornered enemy
    Everything gets eaten in the end | face death, stomach something grim or stay calm
    You can’t rush a river | be patient, wait out a storm or cool a temper
    I know that smell | follow a trail, name a herb or spot rot
    This place remembers | sense old magic, find what’s buried or show respect`,
  Guardian: `
    Stand behind me | protect someone, hold a door or look braver than you feel
    I’ve had worse | ignore pain, face a threat or reassure a friend
    Not one step further | block the way, stare someone down or keep your footing
    Nobody gets left | carry someone, go back or refuse a bad order
    I’ll take first watch | stay awake, notice trouble or earn some trust
    I can do this all night | outlast, endure or wear someone down`,
  Ranger: `
    Something’s been through here | track, spot an ambush or read a room
    Quiet. Listen | hear what’s coming, sneak or hush a crowd
    I work better alone | scout ahead, fend for yourself or slip away
    It’s closer than it looks | judge a distance, a shot or a jump
    We’ll lose them at the river | escape, hide a trail or plan a route
    Never eat the red ones | forage, spot poison or look after beginners`,
  Rogue: `
    It was like that when I got here | talk your way out, look innocent or shift the blame
    I know a guy | find a contact, a buyer or a rumour
    Don’t touch that | spot a trap, handle something delicate or stop a fool
    There’s always a back door | find a way out, a loophole or a weak point
    Count your fingers | pick a pocket, cheat at cards or spot a cheat
    Smile and keep walking | bluff past guards, blend in or stay calm`,
  Seraph: `
    Someone up there is watching | keep faith, face the dark or awe a believer
    You can put that down now | talk someone out of violence, grief or guilt
    I forgive you. Duck | surprise someone, show mercy or strike first
    This isn’t your day to die | save a life, lift spirits or defy fate
    Kneel, or don’t. It’s your choice | show authority, offer terms or win respect
    I’ve seen what’s on the other side | deal with the dead, the dying or the doubtful`,
  Sorcerer: `
    It does that sometimes | explain away magic, stay calm or hide a mistake
    Stand back. No, further | handle dangerous power, clear a space or scare someone
    My grandmother could do worse | know about bloodlines, boast or respect your elders
    I can feel it humming | sense magic, test an object or find its source
    Nobody taught me, I just know | trust your gut, improvise or surprise an expert
    Well, now it’s on fire | deal with fire, chaos or unhappy hosts`,
  Warrior: `
    I’ve buried better than you | face down an enemy, stay cold or remember the fallen
    Wrong foot forward | judge a fighter, spot a weakness or teach
    Every war starts like this | read a battlefield, a parley or a bad mood
    Mine’s the one with the notches | know weapons, impress a soldier or find your gear
    Breathe. Then hit it | stay calm, steady a friend or break something
    Last one standing buys | drink, bond with strangers or keep going`,
  Wizard: `
    I read about this once | recall a fact, name a monster or sound certain
    Technically, that’s not a ghost | study the strange, correct someone or stay unafraid
    Hold this, and don’t drop it | handle odd objects, give orders or run a risky test
    Give me five minutes and a candle | solve a puzzle, study a text or focus
    I have a theory | plan, spot a pattern or argue a point
    That’s not what the inscription says | read old scripts, catch a lie or notice a detail`,
}, true)
