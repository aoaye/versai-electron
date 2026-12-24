import { cleanupSegment } from '../../../src/main/structuredGeneration/cleanupChunks'

describe('post-service transcript cleanup', () => {
  it('formats explicit spoken citations in order before measuring drift', async () => {
    const raw =
      'read First Kings chapter 8 verse 28, then John chapter three verses sixteen through eighteen.'
    const formatted = 'read 1 Kings 8:28, then John 3:16-18.'
    const complete = jest.fn(async (text: string) => text)
    expect(await cleanupSegment(raw, complete)).toEqual({ text: formatted, chunks: 1, rejected: 0 })
    expect(complete).toHaveBeenCalledWith(formatted)
  })

  it('keeps ambiguity, verse lists, and ordinary uses of names unchanged', async () => {
    const text = 'Mark the time. John spoke of a job. Read John 3:16,18 and Jude 5.'
    expect((await cleanupSegment(text, async (t) => t)).text).toBe(text)
  })

  it('allows capitalization, punctuation and filler deletion at the lower bound', async () => {
    expect(await cleanupSegment('um let us pray', async () => 'Let us pray.')).toEqual({
      text: 'Let us pray.',
      rejected: 0,
      chunks: 1
    })
  })

  it.each([
    ['read John 3:16 aloud', 'Read John. 3:16 aloud.'],
    ['read 3 16 aloud together', 'Read 3 : 16 aloud together.'],
    ['um uh let us pray', 'Let us pray.'],
    ['let us pray', 'Let us pray together.'],
    [
      'read it here as we begin our next lesson today',
      'Sure! Read it here as we begin our next lesson today.'
    ],
    [
      'we shall gather as a family in this place now',
      'we shall gather as a family in this place place'
    ],
    [
      'we shall gather as a family in this place now',
      'we shall gather as a family in this place now now now'
    ],
    ['his word remains true', 'His word seems true.'],
    ['read it again', ''],
    ['read John 3:16 aloud', 'Read John 3:17 aloud.'],
    ['read John 3:16 aloud', 'Read Luke 3:16 aloud.'],
    ['read John 3:16 aloud', 'Read John 3-16 aloud.'],
    ['read John 3:16-18 aloud', 'Read John 3:16,18 aloud.'],
    ['read John 3:16 through 18', 'Read John 3:16 through 19.'],
    ['read first John chapter two', 'Read 2 John 2.'],
    ['read chapter two verse four', 'Read chapter two verse five.'],
    ['read 3:16 and 4:18', 'Read 4:18 and 3:16.'],
    ['read Luke 3:16 and John 3:16', 'Read John 3:16 and Luke 3:16.'],
    ['read 3:16 3:16 and then go on together', 'Read 3:16 and then go on together.'],
    ['read 3:16 and then go on together', 'Read 3:16 3:16 and then go on together.']
  ])('restores raw text for %s → %s', async (text, proposal) => {
    expect(await cleanupSegment(text, async () => proposal)).toEqual({
      text,
      chunks: 1,
      rejected: 1
    })
  })

  it('rejects only the affected chunk, preserving raw spacing and spelling', async () => {
    const text = '  hi. welcome! come here?\n First   Kings chapter 8 verse 28  '
    const complete = jest
      .fn()
      .mockResolvedValueOnce('Hi. Welcome! Come here?')
      .mockResolvedValueOnce('1 Kings 8:29')
    expect(await cleanupSegment(text, complete)).toEqual({
      text: '  Hi. Welcome! Come here?\n First   Kings chapter 8 verse 28  ',
      chunks: 2,
      rejected: 1
    })
  })

  it('preserves incomplete references and keeps compact ranges together', async () => {
    const raw = 'read John chapter 3 verse'
    expect((await cleanupSegment(raw, async (t) => t)).text).toBe(raw)
    const prompts: string[] = []
    await cleanupSegment('go '.repeat(50) + 'John chapter 3 verses 16-18 here', async (t) => {
      prompts.push(t)
      return t
    })
    expect(prompts[0]).toContain('John 3:16-18')
  })

  it('counts sentence boundaries even without intervening spaces', async () => {
    const prompts: string[] = []
    const raw = 'One.Two.Three.Four.'
    expect(
      (
        await cleanupSegment(raw, async (t) => {
          prompts.push(t)
          return t
        })
      ).text
    ).toBe(raw)
    expect(prompts).toEqual(['One.Two.Three.', 'Four.'])
  })

  it('bounds unpunctuated speech without splitting references', async () => {
    const text = 'go '.repeat(54) + 'First Kings chapter 8 verse 28 ' + 'pray '.repeat(100)
    const prompts: string[] = []
    const result = await cleanupSegment(text, async (t) => {
      prompts.push(t)
      return t
    })
    expect(result.chunks).toBe(3)
    expect(prompts[1]).toMatch(/^1 Kings 8:28 /)
    expect(prompts.every((t) => t.split(' ').length <= 55)).toBe(true)
    expect(result.text).toBe(text.replace('First Kings chapter 8 verse 28', '1 Kings 8:28'))
  })

  it('bounds multibyte prompts and bypasses oversized indivisible words', async () => {
    const text = '🙌 '.repeat(120) + 'a'.repeat(500)
    const result = await cleanupSegment(text, async (t) => {
      expect(Buffer.byteLength(t)).toBeLessThanOrEqual(384)
      return t
    })
    expect(result.text).toBe(text)
    expect(result.rejected).toBeGreaterThanOrEqual(1)
  })

  it('skips blank inputs and propagates completion failures', async () => {
    const error = new Error('cancelled')
    const complete = jest.fn().mockRejectedValue(error)
    expect(await cleanupSegment('  ', complete)).toEqual({ text: '  ', chunks: 0, rejected: 0 })
    await expect(cleanupSegment('first. second. third. fourth.', complete)).rejects.toBe(error)
    expect(complete).toHaveBeenCalledTimes(1)
  })
})

it.each([
  ['John chapter three verse twenty First Kings chapter 8 verse 28', 'John 3:20 1 Kings 8:28'],
  ['Read John chapter twenty First Corinthians chapter 2', 'Read John 20 1 Corinthians 2'],
  [
    'Psalms chapter 119 verse one hundred and five',
    'Psalms chapter 119 verse one hundred and five'
  ],
  [
    'Psalm chapter one hundred and nineteen verse one hundred and five',
    'Psalm chapter one hundred and nineteen verse one hundred and five'
  ]
])('preserves adjacent numbered books and ambiguous hundreds in %s', async (raw, expected) => {
  expect((await cleanupSegment(raw, async (t) => t)).text).toBe(expected)
})
it.each(['One.2 men arrived.3 men left.4 prayed.5 waited.', 'One.”Two.”Three.”Four.”'])(
  'limits compact sentences with digits and quotes in %s',
  async (raw) => {
    const result = await cleanupSegment(raw, async (t) => t)
    expect(result).toEqual({ text: raw, chunks: 2, rejected: 0 })
  }
)

it.each([
  'John chapter one twenty three',
  'John chapter three verse one two',
  'John chapter three verse twenty first thing'
])('does not silently reinterpret %s', async (raw) => {
  expect((await cleanupSegment(raw, async (t) => t)).text).toBe(raw)
})

it.each([
  'Psalm chapter one oh three verse one',
  'Psalm chapter one zero three',
  'Psalm chapter one 0 three',
  'read Psalm chapter twenty, one moment please',
  'read Jude chapter one',
  'Philemon chapter 1',
  'read 2 John chapter 3'
])('retains the original when chapter semantics could change in %s', async (raw) => {
  expect((await cleanupSegment(raw, async (t) => t)).text).toBe(raw)
})
it.each([
  ['read John 3:16 through 18', 'Read John 3:16. Through 18.'],
  ['read John 3:16 18', 'Read John 3:16‑18.'],
  ['read John 3:16 18', 'Read John 3:16&18.']
])('rejects altered range punctuation in %s', async (raw, proposal) => {
  expect((await cleanupSegment(raw, async () => proposal)).rejected).toBe(1)
})
it.each([
  ['Read John 3:16 through eighteen', 'Read John 3:16. Through eighteen.'],
  ['Read first John three sixteen', 'Read first. John three sixteen.'],
  ['I read John three sixteen through eighteen', 'I read John three sixteen, through eighteen.']
])('keeps spoken address boundaries intact in %s', async (raw, candidate) => {
  expect((await cleanupSegment(raw, async () => candidate)).rejected).toBe(1)
})
it.each([
  'Read John chapter three verse twenty oh Lord',
  'Read John chapter three verse twenty zero'
])('keeps adjacent zero wording in %s', async (raw) => {
  expect((await cleanupSegment(raw, async (t) => t)).text).toBe(raw)
})
it.each(['to 3:18', 'through verse 18', 'through eighteen'])(
  'protects ranges across a prompt boundary before %s',
  async (end) => {
    const text = 'go '.repeat(53) + 'John 3:16 ' + end
    const result = await cleanupSegment(text, async (prompt) => prompt.replace('3:16', '3:16.'))
    expect(result.text).toBe(text)
    expect(result.rejected).toBeGreaterThan(0)
  }
)

it.each([
  'Read John chapter three verse twenty one more time',
  'Read John chapter three verse twenty two more times',
  'Read John chapter three verse twenty two Timothy chapter 2 verse 2',
  'Read John chapter three verse twenty one Kings chapter 8 verse 28'
])('preserves ambiguous multiword endings in %s', async (raw) => {
  expect((await cleanupSegment(raw, async (t) => t)).text).toBe(raw)
})

it.each([
  ['Read I Jn 3:16 aloud', 'Read I. Jn 3:16 aloud.'],
  ['Read 1JN 3:16 aloud', 'Read 1JN. 3:16 aloud.'],
  ['Read John 3:16b–17', 'Read John 3:16b.–17.'],
  ['Read John 3:16a 18', 'Read John 3:16a–18.']
])('preserves book aliases and verse suffixes in %s', async (raw, proposal) => {
  expect(await cleanupSegment(raw, async () => proposal)).toEqual({
    text: raw,
    chunks: 1,
    rejected: 1
  })
})

it('bypasses long quote runs without scanning backwards at each character', async () => {
  const text = '”'.repeat(30000)
  const complete = jest.fn()
  expect(await cleanupSegment(text, complete)).toEqual({ text, chunks: 1, rejected: 1 })
  expect(complete).not.toHaveBeenCalled()
})

it.each([
  'Read John chapter three verse one to one another',
  'Read John chapter three verse two to three more times',
  'Read John chapter three verse fourth-fifth',
  'Read John chapter three verses 14-14',
  'Read John chapter three verses sixteen through sixteen',
  'Read John chapter three verse ten : twelve'
])('does not infer ranges or compound values from %s', async (raw) => {
  expect((await cleanupSegment(raw, async (t) => t)).text).toBe(raw)
})

it.each([
  '2 Corinthian',
  'two Thessalonian',
  'two core in thians',
  'two Corinthians',
  'two Timothy',
  'two Cor',
  'two Tim',
  '2 Cor',
  'three Jn'
])('keeps a numbered book after a range cue intact for %s', async (book) => {
  const raw = 'Read Psalm chapter 119 verses one through ' + book + ' chapter three verse four'
  expect((await cleanupSegment(raw, async (t) => t)).text).toBe(raw)
})

it.each([
  'من هنا؟ من هناك؟ من أنت؟ من معي؟',
  'हम आए। हम बैठे। हम बोले। हम गए।',
  '「一。」「二。」「三。」「四。」'
])('limits prompts to three sentences across scripts in %s', async (raw) => {
  expect(await cleanupSegment(raw, async (t) => t)).toEqual({ text: raw, chunks: 2, rejected: 0 })
})
