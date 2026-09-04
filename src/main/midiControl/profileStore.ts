/**
 * Atomic MIDI control profile persistence (VRS-234).
 * Profiles survive capability downgrade unchanged on disk.
 */

import { app } from 'electron'
import path from 'node:path'
import {
  emptyMidiControlProfile,
  migrateMidiControlProfile,
  type MidiControlProfile
} from '../../shared/midiControl'
import { atomicWriteJson, readJsonFile } from '../localControl/atomicJson'

function profilePath(): string {
  return path.join(app.getPath('userData'), 'midi-control', 'profile.json')
}

export async function loadMidiControlProfile(): Promise<MidiControlProfile> {
  const raw = await readJsonFile<unknown>(profilePath())
  if (raw == null) return emptyMidiControlProfile()
  return migrateMidiControlProfile(raw)
}

export async function saveMidiControlProfile(profile: MidiControlProfile): Promise<void> {
  await atomicWriteJson(profilePath(), profile)
}

/** Test helper — write arbitrary JSON as on disk (pre-migration). */
export async function writeRawMidiControlProfileForTests(raw: unknown): Promise<string> {
  const file = profilePath()
  await atomicWriteJson(file, raw)
  return file
}
