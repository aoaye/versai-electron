import { app } from 'electron'
import path from 'node:path'
import {
  emptyTimecodeCuesProfile,
  migrateTimecodeCuesProfile,
  type TimecodeCuesProfile
} from '../../shared/timecodeCues'
import { atomicWriteJson, readJsonFile } from '../localControl/atomicJson'

function profilePath(): string {
  return path.join(app.getPath('userData'), 'timecode-cues', 'profile.json')
}

export async function loadTimecodeCuesProfile(): Promise<TimecodeCuesProfile> {
  const raw = await readJsonFile<unknown>(profilePath())
  if (raw == null) return emptyTimecodeCuesProfile()
  return migrateTimecodeCuesProfile(raw)
}

export async function saveTimecodeCuesProfile(profile: TimecodeCuesProfile): Promise<void> {
  await atomicWriteJson(profilePath(), profile)
}
