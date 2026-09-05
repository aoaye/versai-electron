import { app } from 'electron'
import path from 'node:path'
import {
  emptyLightingControlProfile,
  migrateLightingControlProfile,
  type LightingControlProfile
} from '../../shared/lightingControl'
import { atomicWriteJson, readJsonFile } from '../localControl/atomicJson'

function profilePath(): string {
  return path.join(app.getPath('userData'), 'lighting-control', 'profile.json')
}

export async function loadLightingControlProfile(): Promise<LightingControlProfile> {
  const raw = await readJsonFile<unknown>(profilePath())
  if (raw == null) return emptyLightingControlProfile()
  return migrateLightingControlProfile(raw)
}

export async function saveLightingControlProfile(profile: LightingControlProfile): Promise<void> {
  await atomicWriteJson(profilePath(), profile)
}
