import { randomUUID } from 'node:crypto'
import type { BrowserWindow, IpcMainInvokeEvent, WebContents, WebFrameMain } from 'electron'
import { z } from 'zod'
import { publishedNoticeSchema, type Destination, type Layers } from '../shared/production'

const schema = z
  .object({
    image: z
      .string()
      .max(250000)
      .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/)
      .optional(),
    inset: z.boolean().optional(),
    notice: publishedNoticeSchema.optional()
  })
  .strict()
  .refine((frame) => Object.keys(frame).length === 0 || !!(frame.image || frame.notice))

export function isOperatorFrame(
  event: IpcMainInvokeEvent,
  operator: BrowserWindow | null
): boolean {
  return (
    !!operator &&
    !operator.isDestroyed() &&
    event.sender === operator.webContents &&
    !event.sender.isDestroyed() &&
    !!event.senderFrame &&
    event.senderFrame === operator.webContents.mainFrame
  )
}

interface Publication {
  id: string
  owner: WebFrameMain
  target: Destination
  output: WebContents
}

// One publisher for the combined camera and notice snapshot. A document reload
// can reuse both the BrowserWindow and its webContents.
export class ProductionSessions {
  private ready = new WeakSet<WebContents>()
  private active?: Publication
  // A queued clear cannot prove the previously painted frame has disappeared.
  private used = new WeakSet<WebContents>()

  hasAuthorizedLayers(contents: WebContents): boolean {
    return this.used.has(contents)
  }

  watch(contents: WebContents): void {
    const invalidate = (): void => {
      this.ready.delete(contents)
      if (this.active?.output === contents) this.active = undefined
    }
    contents.on('did-start-navigation', ({ isMainFrame, isSameDocument }) => {
      if (isMainFrame && !isSameDocument) invalidate()
    })
    contents.on('render-process-gone', invalidate)
    contents.on('destroyed', invalidate)
    contents.on('did-finish-load', () => {
      this.ready.add(contents)
    })
  }

  stop(contents?: WebContents): void {
    const current = this.active
    if (!current || (contents && current.output !== contents)) return
    this.active = undefined
    if (
      this.ready.has(current.output) &&
      !current.output.isDestroyed() &&
      !current.output.isLoadingMainFrame()
    )
      this.deliver(current.output, {})
  }

  private deliver(output: WebContents, frame: Layers): boolean {
    try {
      output.send('production:update', frame)
      return true
    } catch {
      return false
    }
  }

  constructor(
    private resolve: (target: Destination) => BrowserWindow | null,
    private operator: () => BrowserWindow | null,
    private standby: () => boolean
  ) {}

  private destination(target: Destination): WebContents | null {
    if (this.standby() || (target !== 'Audience' && target !== 'Stream')) return null
    const win = this.resolve(target)
    if (!win || win.isDestroyed()) return null
    const output = win.webContents
    return this.ready.has(output) && !output.isDestroyed() && !output.isLoadingMainFrame()
      ? output
      : null
  }

  begin(event: IpcMainInvokeEvent, target: Destination): string | null {
    if (!isOperatorFrame(event, this.operator()) || !event.senderFrame) return null
    const output = this.destination(target)
    if (!output) return null
    this.stop()
    const id = randomUUID()
    this.used.add(output)
    this.active = { id, owner: event.senderFrame, target, output }
    return id
  }

  private session(event: IpcMainInvokeEvent, id: unknown): Publication | undefined {
    const current = this.active
    if (
      !current ||
      current.id !== id ||
      !isOperatorFrame(event, this.operator()) ||
      current.owner !== event.senderFrame
    )
      return
    if (this.destination(current.target) !== current.output) {
      this.active = undefined
      return
    }
    return current
  }

  send(event: IpcMainInvokeEvent, id: unknown, data: unknown): boolean {
    const current = this.session(event, id)
    if (!current) return false
    const frame = schema.safeParse(data)
    if (!frame.success) {
      this.stop()
      return false
    }
    const notice = frame.data.notice
    if (notice) {
      const remaining = notice.expiresAt - Date.now()
      if (remaining > notice.seconds * 1000) {
        this.stop()
        return false
      }
      if (remaining <= 0) delete frame.data.notice
    }
    if (!this.deliver(current.output, frame.data)) {
      this.stop()
      return false
    }
    return true
  }

  end(event: IpcMainInvokeEvent, id: unknown): boolean {
    if (!this.session(event, id)) return false
    this.stop()
    return true
  }
}
