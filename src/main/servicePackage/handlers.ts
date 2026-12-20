import path from 'node:path'
import { cacheService, selectedSongs } from './import'
import { inspectServicePackage } from './container'
import type { ServiceManifest } from '../../shared/servicePackage'
import { app, ipcMain, dialog, type WebContents } from 'electron'
import { z } from 'zod'
import type { ProjectData } from '../../shared/types'
import { collectService, publishService, type ExportPlan } from './export'

type Job = { id: string; controller: AbortController; plan?: ExportPlan; publishing?: boolean }

export function registerServiceExport(): void {
  const reviews = new WeakMap<
    WebContents,
    {
      id: string
      file: string
      manifest?: ServiceManifest
      controller: AbortController
      opening?: boolean
    }
  >()
  ipcMain.handle('project:inspectPortable', async ({ sender }, id: string, file: string) => {
    const old = reviews.get(sender)
    old?.controller.abort()
    const controller = new AbortController()
    const review = { id, file, controller }
    reviews.set(sender, review)
    const stop = (): void => controller.abort()
    sender.once('destroyed', stop)
    controller.signal.addEventListener('abort', () => sender.removeListener('destroyed', stop), {
      once: true
    })
    try {
      const { manifest } = await inspectServicePackage(file, controller.signal)
      controller.signal.throwIfAborted()
      Object.assign(review, { manifest })
      return manifest
    } catch (error) {
      controller.abort()
      throw error
    }
  })
  ipcMain.handle('project:cancelPortable', ({ sender }, id: string) => {
    const current = reviews.get(sender)
    if (current && current.id === id) {
      current.controller.abort()
      reviews.delete(sender)
    }
  })
  ipcMain.handle('project:openPortable', async ({ sender }, id: string, ids: string[]) => {
    const current = reviews.get(sender)
    if (!current?.manifest || current.id !== id || current.opening)
      throw new Error('Review the package first.')
    current.opening = true
    try {
      const songs = selectedSongs(current.manifest, z.array(z.string().uuid()).max(4096).parse(ids))
      const library = songs.length ? await import('../../db/repositories/songRepository') : null
      return await cacheService(
        current.file,
        path.join(app.getPath('userData'), 'portable-services'),
        current.manifest,
        current.controller.signal,
        () => library?.importServiceSongs(songs)
      )
    } finally {
      current.controller.abort()
      if (reviews.get(sender) === current) reviews.delete(sender)
    }
  })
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
