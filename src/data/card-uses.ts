/** Where each domain card earns its place. My own reading of the rules text, not part of the SRD. Anything not listed is for battle. */
export type Use = 'story' | 'battle' | 'both'

export const STORY = [
  'Deft Deceiver', 'Pick and Pull', 'Uncanny Disguise', 'Gifted Tracker', 'Nature\'s Tongue',
  'Floating Eye', 'A Soldier\'s Bond', 'Book of Vagras', 'Tell No Lies', 'Final Words',
  'Soothing Speech', 'Through Your Eyes', 'Stealth Expertise', 'Divination',
  'Teleport', 'Thought Delver', 'Shape Material',
  'Rift Walker', 'Recovery', 'Dark Whispers', 'Mass Disguise', 'Forager',
  'Book of Homet', 'Endless Charisma', 'Safe Haven', 'Astral Projection', 'Sensory Projection', 'Notorious', 'Resurrection',
]
export const BOTH = [
  'Wall Walk', 'Book of Illiat', 'Book of Tyfar', 'Enrapture', 'Inspirational Words', 'Mending Touch', 'Reassurance',
  'Book of Sitil', 'Midnight Spirit', 'Natural Familiar', 'Healing Hands', 'Bold Presence',
  'Counterspell', 'Flight', 'Tactician', 'Book of Korvax', 'Invisibility', 'Veil of Night', 'Towering Stalk', 'Voice of Reason', 'Lean on Me',
  'Blink Out', 'Book of Exota', 'Book of Grynn', 'Healing Field', 'Support Tank',
  'Premonition', 'Manifest Wall', 'Hush', 'Phantom Retreat',
  'Telekinesis', 'Share the Burden', 'Conjured Steeds', 'Restoration', 'Inevitable',
  'Arcana-Touched', 'Codex-Touched', 'Midnight-Touched', 'Sage-Touched', 'Wild Surge',
  'Book of Vyola', 'Mass Enrapture', 'Full Surge',
  'Book of Ronin', 'Copycat', 'Master of the Craft', 'Fane of the Wilds', 'Plant Dominion', 'Overwhelming Aura',
  'Adjust Reality', 'Book of Yarrow', 'Specter of the Dark', 'Invigoration',
]
export const cardUse = (name: string): Use => (STORY.includes(name) ? 'story' : BOTH.includes(name) ? 'both' : 'battle')
