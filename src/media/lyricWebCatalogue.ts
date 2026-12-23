import { parseFragment, type DefaultTreeAdapterMap } from 'parse5'
import type { LyricSearchMatch } from '../shared/songModel/prepareLyrics'

type Node = DefaultTreeAdapterMap['node']
export function extractVerse(html: string): string {
  const blocks: string[] = []
  function visit(node: Node, verse = false): string {
    if ('value' in node) return verse ? node.value : ''
    if (!('childNodes' in node)) return ''
    const tag = 'tagName' in node ? node.tagName : ''
    const classes =
      'attrs' in node ? (node.attrs.find((a) => a.name === 'class')?.value.split(/\s+/) ?? []) : []
    if (['script', 'style', 'sup', 'nav'].includes(tag) || classes.includes('ws-poem-versenum'))
      return ''
    if (tag === 'br') return '\n'
    const root = !verse && (classes.includes('poem') || classes.includes('ws-poem'))
    const text = node.childNodes.map((n) => visit(n, verse || root)).join('')
    if (root) {
      blocks.push(text)
      return ''
    }
    return (
      text +
      (classes.includes('ws-poem-stanza') ? '\n\n' : classes.includes('ws-poem-line') ? '\n' : '')
    )
  }
  visit(parseFragment(html))
  return blocks
    .join('\n\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .normalize()
}
async function request(params: Record<string, string>, signal: AbortSignal): Promise<unknown> {
  const url = new URL('https://en.wikisource.org/w/api.php')
  url.search = new URLSearchParams({ ...params, format: 'json', formatversion: '2' }).toString()
  const res = await fetch(url, {
    signal,
    redirect: 'error',
    headers: { 'User-Agent': 'VersAI/1.0 (https://github.com/aoaye/versai-electron)' }
  })
  if (res.status === 429) throw Error('rate-limit')
  if (!res.ok) throw Error('Wikisource unavailable')
  const data = await res.json()
  if (data?.error) throw Error(data.error.code === 'ratelimited' ? 'rate-limit' : 'API error')
  return data
}
export async function searchVersePages(
  title: string,
  warnings: string[] = []
): Promise<LyricSearchMatch[]> {
  const signal = AbortSignal.timeout(7000)
  const result = (await request(
    {
      action: 'query',
      list: 'search',
      srsearch: 'intitle:"' + title.replace(/"/g, '') + '"',
      srlimit: '3'
    },
    signal
  )) as { query?: { search?: { title: string; pageid: number }[] } }
  const pages = result.query?.search
  if (!Array.isArray(pages)) throw Error('Invalid response')
  const rows = await Promise.allSettled(
    pages.slice(0, 3).map(async (page) => {
      if (!Number.isSafeInteger(page.pageid) || typeof page.title !== 'string')
        throw Error('Invalid page')
      const data = (await request(
        { action: 'parse', pageid: String(page.pageid), prop: 'text' },
        signal
      )) as { parse?: { text?: string } }
      const html = data.parse?.text
      if (typeof html !== 'string' || html.length > 600000) throw Error('Invalid page')
      const text = extractVerse(html)
      if (!text.includes('\n') || text.length > 50000) return []
      return [
        {
          id: 'ws-' + page.pageid,
          title: page.title,
          artist: '',
          album: '',
          text,
          source: 'Wikisource',
          url: 'https://en.wikisource.org/?curid=' + page.pageid
        }
      ]
    })
  )
  const failed = rows.filter((r) => r.status === 'rejected')
  if (failed.length) {
    if (failed.length === rows.length) throw failed[0].reason
    warnings.push(
      failed.some((r) => r.reason?.message === 'rate-limit')
        ? 'Wikisource limited requests. Try again later.'
        : 'Some Wikisource pages could not be read.'
    )
  }
  return rows.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
}
