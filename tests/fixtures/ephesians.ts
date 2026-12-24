/** Synthetic KJV reading. The speaker starts the next verse before the slide changes. */
export const ephesians = [
  'Finally my brethren be strong in the Lord and in the power of his might',
  'Put on the whole armour of God that ye may be able to stand against the wiles of the devil',
  'For we wrestle not against flesh and blood but against principalities against powers against the rulers of the darkness of this world against spiritual wickedness in high places',
  'Wherefore take unto you the whole armour of God that ye may be able to withstand in the evil day and having done all to stand',
  'Stand therefore having your loins girt about with truth and having on the breastplate of righteousness'
]

export function readingThrough(index: number): string {
  return [...ephesians.slice(0, index + 1), ephesians[index + 1]!.split(' ').slice(0, 4).join(' ')]
    .join(' ')
    .replace('and having done', 'and done')
}
