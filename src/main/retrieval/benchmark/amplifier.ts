const GLOSSES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bLord\b/g, 'Lord (Yahweh, the covenant God)'],
  [/\bGod\b/g, 'God (the Almighty)'],
  [/\bbelieve\b/gi, 'believe (trust, rely on)'],
  [/\blove\b/gi, 'love (agape, self-giving)'],
  [/\bsalvation\b/gi, 'salvation (deliverance, rescue)'],
  [/\bgrace\b/gi, 'grace (unearned favour)'],
  [/\bfaith\b/gi, 'faith (confident trust)'],
  [/\bpeace\b/gi, 'peace (shalom, wholeness)'],
  [/\bsin\b/gi, 'sin (missing the mark, rebellion)'],
  [/\bSpirit\b/g, 'Spirit (the Holy Spirit)'],
  [/\bkingdom\b/gi, "kingdom (God's reign)"],
  [/\bheart\b/gi, 'heart (inner being)'],
  [/\bsoul\b/gi, 'soul (the living person)'],
  [/\brighteousness\b/gi, 'righteousness (right standing with God)'],
  [/\bforgive(?:ness)?\b/gi, 'forgive (release the debt)']
]

/**
 * Synthetic paraphrase-heavy pivot: WEB (or any modern text) with bracketed interpretive
 * expansions. Used because copyrighted amplified/paraphrase translations cannot be shipped.
 * This isolates the mechanism the ticket wants measured — extra gloss vs token-limit noise.
 */
export function amplifyVerseText(raw: string): string {
  let text = raw
  for (const [pattern, replacement] of GLOSSES) {
    text = text.replace(pattern, replacement)
  }
  return text
}
