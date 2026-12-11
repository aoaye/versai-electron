import { writeFile } from 'node:fs/promises'
import { expect, type Locator, type Page, type TestInfo } from '@playwright/test'

interface Interaction {
  task: string
  elapsedMs: number
  firstClick: string | null
  clicks: number
}

export class OperatorAudit {
  private results: Interaction[] = []
  private clicks: string[] = []
  constructor(
    private readonly page: Page,
    private readonly info: TestInfo
  ) {}

  async click(label: string, control: Locator): Promise<void> {
    // At default zoom the center of a button must be visible and hit-testable
    // before Playwright scrolls it into view or retries via another point.
    await expect(control, label).toBeVisible()
    await expect
      .poll(
        () =>
          control.evaluate((element) => {
            const r = element.getBoundingClientRect()
            const target = element.ownerDocument.elementFromPoint(
              r.left + r.width / 2,
              r.top + r.height / 2
            )
            return Boolean(target && element.contains(target))
          }),
        { message: label + ' has an unobscured click target' }
      )
      .toBe(true)
    this.clicks.push(label)
    await control.click()
  }

  async task(task: string, perform: () => Promise<void>): Promise<void> {
    this.clicks = []
    const start = performance.now()
    await perform()
    this.results.push({
      task,
      elapsedMs: Math.round(performance.now() - start),
      clicks: this.clicks.length,
      firstClick: this.clicks[0] ?? null
    })
  }

  async assertContinuousText(control: Locator, during: () => Promise<void>): Promise<void> {
    const expected = await control.innerText()
    const samples = await control.evaluateHandle((node) => {
      const observed = { values: [] as string[], observer: new MutationObserver(collect) }
      function collect(): void {
        const value = (node as HTMLElement).innerText
        if (observed.values.at(-1) !== value) observed.values.push(value)
      }
      collect()
      observed.observer.observe(node, { childList: true, subtree: true, characterData: true })
      return observed
    })
    try {
      await during()
      expect(await control.innerText()).toBe(expected)
      expect(await samples.evaluate((s) => s.values)).toEqual([expected])
    } finally {
      await samples.evaluate((s) => s.observer.disconnect())
      await samples.dispose()
    }
  }

  async sampleIdleControl(label: string, control: Locator): Promise<void> {
    const sample = await control.evaluate(async (element) => {
      const frames: {
        at: number
        hit: boolean
        x: number
        y: number
        width: number
        height: number
      }[] = []
      const start = performance.now()
      while (performance.now() - start < 280 || frames.length < 2) {
        const at = await new Promise<number>((resolve) => requestAnimationFrame(resolve))
        const r = element.getBoundingClientRect()
        const target = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
        frames.push({
          at,
          hit: element.isConnected && !!target && element.contains(target),
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.height
        })
      }
      return frames
    })
    await this.info.attach('frames-' + label, {
      body: JSON.stringify(sample),
      contentType: 'application/json'
    })
    expect(
      sample.every((frame) => frame.hit),
      label + ' stayed visible and reachable'
    ).toBe(true)
    const first = sample[0]
    for (const frame of sample) {
      expect(
        Math.abs(first.x - frame.x) + Math.abs(first.y - frame.y),
        label + ' stayed in place'
      ).toBeLessThanOrEqual(2)
    }
  }

  async checkTextContrast(label: string, control: Locator): Promise<void> {
    const sample = await control.evaluate((element) => {
      // Canvas resolves rgb(), color() and oklch() into sRGB for compositing.
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 1
      const context = canvas.getContext('2d', { willReadFrequently: true })!
      const channels = (color: string): number[] => {
        context.clearRect(0, 0, 1, 1)
        context.fillStyle = color
        context.fillRect(0, 0, 1, 1)
        return Array.from(context.getImageData(0, 0, 1, 1).data).map((value) => value / 255)
      }
      const over = (front: number[], back: number[]): number[] =>
        back.map((value, i) => front[i] * front[3] + value * (1 - front[3]))
      const layers = []
      for (let node: Element | null = element; node; node = node.parentElement) {
        const style = getComputedStyle(node)
        if (style.backgroundImage !== 'none' || +style.opacity !== 1) return null
        const color = channels(style.backgroundColor)
        layers.push(color)
        // The first opaque surface fully covers backgrounds behind it.
        if (color[3] === 1) break
      }
      const background = layers.reverse().reduce((back, front) => over(front, back), [1, 1, 1])
      const foreground = over(channels(getComputedStyle(element).color), background)
      const luminance = (rgb: number[]): number =>
        rgb.reduce(
          (sum, s, index) =>
            sum +
            [0.2126, 0.7152, 0.0722][index] *
              (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4),
          0
        )
      const [dark, light] = [luminance(background), luminance(foreground)].sort((a, b) => a - b)
      return { ratio: (light + 0.05) / (dark + 0.05), foreground, background }
    })
    await this.info.attach('contrast-' + label, {
      body: JSON.stringify(sample),
      contentType: 'application/json'
    })
    expect(sample, label + ' has solid foreground and background colors').not.toBeNull()
    console.log('Solid text contrast', label, sample!.ratio.toFixed(2))
    expect(sample!.ratio, label + ' small text contrast').toBeGreaterThanOrEqual(4.5)
  }

  async capture(name: string): Promise<void> {
    const path = this.info.outputPath(name + '.png')
    await this.page.evaluate(async () => {
      await document.fonts.ready
      const finite = document.getAnimations().filter((animation) => {
        return Number.isFinite(animation.effect?.getComputedTiming().endTime)
      })
      await Promise.allSettled(finite.map((animation) => animation.finished))
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    })
    await this.page.screenshot({ path, animations: 'disabled' })
    await this.info.attach(name, { path, contentType: 'image/png' })
  }

  async captureBounds(name: string, controls: Record<string, Locator>): Promise<void> {
    const bounds: Record<string, Awaited<ReturnType<Locator['boundingBox']>>> = {}
    for (const [key, control] of Object.entries(controls)) bounds[key] = await control.boundingBox()
    const path = this.info.outputPath(name + '.json')
    await writeFile(path, JSON.stringify(bounds, null, 2))
    await this.info.attach(name, { path, contentType: 'application/json' })
  }

  async report(): Promise<void> {
    const path = this.info.outputPath('operator-task-measurements.json')
    await writeFile(path, JSON.stringify(this.results, null, 2))
    await this.info.attach('operator-task-measurements', { path, contentType: 'application/json' })
  }
}
