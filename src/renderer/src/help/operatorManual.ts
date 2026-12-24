import manual from '../../../../docs/operator-manual/topics.json'

export const helpSettings = [
  'appearance',
  'ai',
  'branding',
  'scripture',
  'storage',
  'backup',
  'shortcuts',
  'outputs'
] as const
export type HelpAction =
  | (typeof helpSettings)[number]
  | 'new-song'
  | 'import-song'
  | 'songs'
  | 'scriptures'
  | 'media-browser'
  | 'camera'
  | 'notices'
  | 'output-preview'
  | 'live-transcript'
  | 'service-review'
export const songActions = {
  'new-song': 'New Song',
  'import-song': 'Import Song'
} as const
export type SongAction = keyof typeof songActions

const actions: readonly HelpAction[] = [
  ...helpSettings,
  'new-song',
  'import-song',
  'songs',
  'scriptures',
  'media-browser',
  'camera',
  'notices',
  'output-preview',
  'service-review',
  'live-transcript'
]
export function isHelpAction(id: string): id is HelpAction {
  return actions.some((action) => action === id)
}

const stopWords = new Set(
  'a an and are can do does for from how i in into is it me my of on or please the this to want where with you'.split(
    ' '
  )
)
export function searchManual(query: string, context: string): typeof manual.topics {
  const tokens = (query.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(
    (word) => !stopWords.has(word)
  )
  const results = manual.topics.map((topic) => {
    const title = topic.title.toLowerCase()
    const keywords = topic.keywords.join(' ')
    const body = topic.steps.join(' ').toLowerCase()
    const contextual = topic.contexts.includes(context) ? 1 : 0
    const score = tokens.reduce(
      (sum, word) =>
        sum +
        (title.includes(word) ? 5 : 0) +
        (keywords.includes(word) ? 4 : 0) +
        (body.includes(word) ? 1 : 0),
      0
    )
    return { topic, score, contextual }
  })
  return results
    .filter((result) => !query.trim() || result.score > 0)
    .sort((a, b) => b.score - a.score || b.contextual - a.contextual)
    .map((result) => result.topic)
}

export const manualEdition = manual.edition
