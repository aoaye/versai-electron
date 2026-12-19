import { ipcMain, dialog, type WebContents } from 'electron'
import { z } from 'zod'
import type { ProjectData } from '../../shared/types'
import { collectService, publishService, type ExportPlan } from './export'

type Job = { id: string; controller: AbortController; plan?: ExportPlan; publishing?: boolean }

export function registerServiceExport(): void {
  const jobs = new WeakMap<WebContents, Job>()
  function clear(owner: WebContents, job: Job): void {
    if (jobs.get(owner) !== job) return
    job.controller.abort()
    jobs.delete(owner)
  }
  ipcMain.handle('project:cancelExport', ({ sender }, id: string) => {
    const job = jobs.get(sender)
    if (job?.id === id && job) clear(sender, job)
  })
  ipcMain.handle('project:reviewExport', async ({ sender }, id: string, plan: ProjectData) => {
    const old = jobs.get(sender)
    if (old) clear(sender, old)
    const job: Job = { id: z.string().uuid().parse(id), controller: new AbortController() }
    jobs.set(sender, job)
    const cleanup = (): void => clear(sender, job)
    sender.once('destroyed', cleanup)
    job.controller.signal.addEventListener(
      'abort',
      () => sender.removeListener('destroyed', cleanup),
      { once: true }
    )
    try {
      job.plan = await collectService(plan, job.controller.signal, (done, total) => {
        if (jobs.get(sender) === job) sender.send('project:exportProgress', id, done, total)
      })
      job.controller.signal.throwIfAborted()
      return job.plan.review
    } catch (error) {
      cleanup()
      throw error
    }
  })
  ipcMain.handle('project:publishExport', async ({ sender }, id: string, confirmed: boolean) => {
    const job = jobs.get(sender)
    if (!job?.plan || job.id !== id || job.publishing || confirmed !== true)
      throw new Error('Review the service and confirm sharing permission.')
    job.publishing = true
    try {
      const result = await dialog.showSaveDialog({
        title: 'Export portable service',
        defaultPath: 'Service.versai',
        filters: [{ name: 'VersAI service', extensions: ['versai'] }]
      })
      if (result.canceled || !result.filePath) return false
      let last = -1
      await publishService(job.plan, result.filePath, job.controller.signal, (done, total) => {
        const percent = Math.floor((done / total) * 100)
        if (percent !== last && jobs.get(sender) === job)
          sender.send('project:exportProgress', id, done, total)
        last = percent
      })
      return true
    } finally {
      clear(sender, job)
    }
  })
}
