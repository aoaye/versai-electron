import { existsSync } from 'node:fs'
import { join } from 'node:path'

// Early packages used the scaffold name. Keep the whole directory in place
// because media and plan references can contain absolute paths.
export function legacyProfile(appData: string, current: string): string | undefined {
  const legacy = join(appData, 'temp-scaffold')
  if (current !== join(appData, 'VersAI') || existsSync(current)) return undefined
  return existsSync(join(legacy, 'database.db')) ? legacy : undefined
}
