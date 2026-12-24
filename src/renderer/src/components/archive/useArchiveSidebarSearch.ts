import { useEffect, useMemo, useReducer, useState } from 'react'
import type { ArchiveSearchHit } from '../../../../shared/serviceArchive'
import type { ArchiveContextMatch } from '../../../../shared/serviceArchive/contextMatches'
import { useArchiveStore } from '../../stores/archiveStore'

type Matches = ReadonlyMap<string, readonly ArchiveContextMatch[]>
const noHits: readonly ArchiveSearchHit[] = []
const empty: Matches = new Map()

export function useArchiveSidebarSearch(
  query: string,
  series: string,
  serviceType: string,
  dateFrom: string
): {
  matches: Matches
  searchHits: readonly ArchiveSearchHit[]
  status: string | null
  invalidate: () => void
} {
  const services = useArchiveStore((s) => s.services)
  const runSearch = useArchiveStore((s) => s.runSearch)
  const [revision, invalidate] = useReducer((n: number) => n + 1, 0)
  // Hide old evidence immediately, including when a correction keeps the same query.
  const request = useMemo(
    () => ({ query, services, revision, series, serviceType, dateFrom }),
    [query, services, revision, series, serviceType, dateFrom]
  )
  const [completedSearch, setCompletedSearch] = useState<typeof request | null>(null)
  const searchError = useArchiveStore((s) => s.searchError)
  const searchHits = useArchiveStore((s) => (s.searchError ? noHits : s.searchHits))
  // The general archive API also ranks unfiltered browse rows and hashed
  // vector neighbours. Neither establishes that the typed words were found.
  const relevantHits = useMemo(
    () =>
      searchHits.filter((hit) =>
        hit.sources.some((source) => source === 'lexical' || source === 'exact_entity')
      ),
    [searchHits]
  )
  const [result, setResult] = useState<{
    request: typeof request
    matches: Matches
    status: string | null
  } | null>(null)

  useEffect(() => {
    const text = request.query.trim()
    if (!text) return
    let disposed = false
    async function lookup(): Promise<void> {
      try {
        const filters = {
          series: request.series || undefined,
          serviceType: request.serviceType || undefined,
          dateFrom: request.dateFrom || undefined
        }
        const response =
          request.series || request.serviceType || request.dateFrom
            ? await window.api.serviceArchive.contextMatches(text, filters)
            : await window.api.serviceArchive.contextMatches(text)
        if (disposed) return
        if (!response.success || !Array.isArray(response.data)) throw new Error()
        const matches = new Map<string, ArchiveContextMatch[]>()
        for (const match of response.data) {
          const time = match.startServiceUs
          if (!match.label?.trim() || (time != null && (!Number.isSafeInteger(time) || time < 0)))
            continue
          const group = matches.get(match.serviceRunId) ?? []
          group.push(match)
          matches.set(match.serviceRunId, group)
        }
        setResult({ request, matches, status: null })
      } catch {
        if (!disposed) setResult({ request, matches: empty, status: 'Context search unavailable.' })
      }
    }
    const timer = setTimeout(() => {
      void runSearch().then(() => {
        if (!disposed) setCompletedSearch(request)
      })
      void lookup()
    }, 250)
    return () => {
      disposed = true
      clearTimeout(timer)
    }
  }, [request, runSearch])

  const current = result?.request === request ? result : null
  return {
    matches: current?.matches ?? empty,
    searchHits: completedSearch === request ? relevantHits : noHits,
    status:
      query.trim() && (!current || completedSearch !== request)
        ? 'Searching services…'
        : (current?.status ?? (current && searchError ? 'Text search unavailable.' : null)),
    invalidate
  }
}
