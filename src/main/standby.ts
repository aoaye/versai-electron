import { app } from 'electron'
import { join } from 'node:path'
import { existsSync, writeFileSync, rmSync } from 'node:fs'

let held = false
function file(): string {
  return join(app.getPath('userData'), 'display-standby.lock')
}
export function loadStandby(): void {
  held = existsSync(file())
}
export function inStandby(): boolean {
  return held
}
export function setStandby(next: boolean): void {
  if (next) writeFileSync(file(), 'Display outputs released by operator')
  else rmSync(file(), { force: true })
  held = next
}
