import { readFileSync, writeFileSync } from 'node:fs'

const directory = new URL('../docs/operator-manual/', import.meta.url)
const { edition, topics } = JSON.parse(readFileSync(new URL('topics.json', directory), 'utf8'))
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- standalone Node.js generator
function escape(value) {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  )
}

const articles = topics
  .map(
    (topic) => `<article id="${escape(topic.id)}" data-terms="${escape(topic.keywords.join(' '))}">
<h2>${escape(topic.title)}</h2><p>${escape(topic.path)}</p>
<ol>${topic.steps.map((step) => '<li>' + escape(step) + '</li>').join('\n')}</ol></article>`
  )
  .join('\n')
const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>VersAI operator manual</title>
<style>
:root { color-scheme: light dark; font: 1rem/1.6 system-ui, sans-serif }
body { margin: auto; max-width: 48rem; padding: 1.5rem } h1,h2 { line-height: 1.2 }
header { border-bottom: 1px solid GrayText; padding-bottom: 1.4rem } header p { margin: 0 }
label { display: block; font-weight: 600; margin-top: 1rem } input { font: inherit; padding: .5rem; width: min(94%, 28rem) }
article { border-bottom: 1px solid GrayText; padding: .5rem 0 } article p { font-weight: 600 } li { margin: .4rem 0 }
</style>
<main><header><p>VersAI · Edition ${escape(edition)}</p><h1>Operator manual</h1>
<label for="query">Search workflows</label><input id="query" type="search" placeholder="Try “import song” or “hidden Library”"></header>
<p id="status" role="status"></p>${articles}</main>
<script>
const input = document.getElementById('query')
const articles = [...document.querySelectorAll('article')]
input.addEventListener('input', () => {
  const words = input.value.toLowerCase().trim().split(/\\s+/)
  let count = 0
  for (const article of articles) {
    const content = (article.textContent + ' ' + article.dataset.terms).toLowerCase()
    article.hidden = !words.every(word => content.includes(word))
    if (!article.hidden) count++
  }
  document.getElementById('status').textContent = count ? count + (count === 1 ? ' workflow' : ' workflows') : 'No matching workflows. Try a control name such as Import Song.'
})
</script></html>
`
const output = new URL('index.html', directory)
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== html)
    throw new Error('Rebuild with node scripts/build-operator-manual.mjs')
} else writeFileSync(output, html)
