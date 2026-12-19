import { randomUUID, createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { app } from 'electron'
import { z } from 'zod'
import type { ProjectData, ProjectMetadata, PlanRevision, RevisionInfo } from '../shared/types'
import { fromLocalFileUrl } from '../shared/utils'
import { isValidProjectData } from './planValidation'
import { writeTextFile } from './writeTextFile'

const infoSchema = z.object({
  id: z.string().uuid(),
  parentId: z.string().uuid().nullable(),
  name: z.string().trim().min(1).max(120),
  createdAt: z.number(),
  planId: z.string(),
  assets: z.array(z.string())
})

function directory(plan: ProjectMetadata): string {
  const key = createHash('sha256').update(plan.id).digest('hex')
  return path.join(app.getPath('userData'), 'checkpoints', key)
}

export function planAssets(plan: ProjectData): string[] {
  const files = new Set<string>()
  function add(value?: string): void {
    if (typeof value === 'string' && value.trim() && !/^(data:|https?:|blob:)/i.test(value))
      files.add(fromLocalFileUrl(value))
  }
  for (const item of plan.items) {
    add(item.filePath)
    for (const slide of plan.slidesData[item.id] ?? []) {
      add(slide.imagePath)
      add(slide.backgroundImage)
      for (const element of slide.elements ?? []) {
        add(element.imagePath)
        add(element.videoPath)
        add(element.posterPath)
      }
    }
  }
  return [...files]
}

export async function saveRevision(plan: ProjectData, name: string): Promise<RevisionInfo> {
  if (!isValidProjectData(plan) || !plan.slidesData) throw new Error('Invalid plan contents.')
  const dir = directory(plan.metadata)
  const info = infoSchema.parse({
    id: randomUUID(),
    planId: plan.metadata.id,
    name,
    createdAt: Date.now(),
    parentId: plan.metadata.checkpointId ?? null,
    assets: planAssets(plan)
  })
  await fs.mkdir(dir, { recursive: true })
  const base = path.join(dir, info.id)
  // Publish the small listing entry last. Incomplete writes never appear in history.
  await writeTextFile(
    base + '.plan',
    JSON.stringify({ items: plan.items, slidesData: plan.slidesData })
  )
  try {
    await writeTextFile(base + '.json', JSON.stringify(info))
  } catch (error) {
    await fs.rm(base + '.plan', { force: true }).catch(() => undefined)
    throw error
  }
  return info
}

async function readInfo(plan: ProjectMetadata, id: string): Promise<RevisionInfo> {
  const file = path.join(directory(plan), z.string().uuid().parse(id) + '.json')
  const info = infoSchema.parse(JSON.parse(await fs.readFile(file, 'utf8')))
  if (info.id !== id || info.planId !== plan.id)
    throw new Error('This checkpoint belongs to a different plan.')
  return info
}

export async function listRevisions(plan: ProjectMetadata): Promise<RevisionInfo[]> {
  const names = await fs.readdir(directory(plan)).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  const list: RevisionInfo[] = []
  for (const name of names) {
    if (!name.endsWith('.json')) continue
    const info = await readInfo(plan, name.slice(0, -5)).catch(() => null)
    if (info) list.push(info)
  }
  return list.sort((a, b) => b.createdAt - a.createdAt)
}

export async function previewRevision(plan: ProjectMetadata, id: string): Promise<PlanRevision> {
  const info = await readInfo(plan, id)
  const data = JSON.parse(await fs.readFile(path.join(directory(plan), info.id + '.plan'), 'utf8'))
  if (
    !data?.slidesData ||
    !isValidProjectData({ metadata: plan, items: data.items, slidesData: data.slidesData })
  )
    throw new Error('This checkpoint is damaged. Choose another checkpoint.')
  const missing: string[] = []
  for (const asset of info.assets) {
    if (
      !path.isAbsolute(asset) ||
      /^[\\/]{2}/.test(asset) ||
      !(await fs.stat(asset).catch(() => null))?.isFile()
    )
      missing.push(asset)
  }
  return { info, items: data.items, slidesData: data.slidesData, missing }
}
