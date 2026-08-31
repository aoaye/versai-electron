import { existsSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve } from 'node:path'

function canonicalProspectivePath(path: string): string {
  const absolute = resolve(path)
  let existing = absolute
  while (!existsSync(existing)) {
    const parent = dirname(existing)
    if (parent === existing) return absolute
    existing = parent
  }
  const canonicalExisting = realpathSync(existing)
  const suffix = relative(existing, absolute)
  return resolve(canonicalExisting, suffix)
}

function isContainedBy(candidate: string, directory: string): boolean {
  const relation = relative(directory, candidate)
  return relation === '' || (!relation.startsWith('..') && !isAbsolute(relation))
}

export function resolveOutputDirectory(
  requestedPath: string,
  checkedReportsDirectory: string,
  runtimeMode: boolean
): string {
  const output = canonicalProspectivePath(requestedPath)
  if (runtimeMode) {
    const checkedReports = canonicalProspectivePath(checkedReportsDirectory)
    if (isContainedBy(output, checkedReports)) {
      throw new Error(
        `Runtime observations cannot be written inside checked-in reports: ${checkedReports}`
      )
    }
  }
  return output
}
