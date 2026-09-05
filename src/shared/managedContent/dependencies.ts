/**
 * Package dependency cycle detection (VRS-238).
 */

import type { PackageDependency } from './types'

export interface DependencyEdge {
  from: string
  to: string
}

/**
 * Detect a directed cycle in an explicit edge list.
 * @returns A cycle path ending where it began (e.g. `['a','b','a']`), or `null` if acyclic.
 */
export function detectDependencyCyclesFromGraph(
  edges: ReadonlyArray<DependencyEdge>
): string[] | null {
  const graph = new Map<string, string[]>()
  for (const { from, to } of edges) {
    const list = graph.get(from) ?? []
    list.push(to)
    graph.set(from, list)
    if (!graph.has(to)) graph.set(to, [])
  }

  const visiting = new Set<string>()
  const visited = new Set<string>()
  const stack: string[] = []

  const dfs = (node: string): string[] | null => {
    if (visiting.has(node)) {
      const idx = stack.indexOf(node)
      return [...stack.slice(idx), node]
    }
    if (visited.has(node)) return null
    visiting.add(node)
    stack.push(node)
    for (const next of graph.get(node) ?? []) {
      const cycle = dfs(next)
      if (cycle) return cycle
    }
    stack.pop()
    visiting.delete(node)
    visited.add(node)
    return null
  }

  for (const node of graph.keys()) {
    const cycle = dfs(node)
    if (cycle) return cycle
  }
  return null
}

/**
 * Detect cycles among package dependencies.
 *
 * Supports:
 * - Root package + direct deps: `detectDependencyCycles(deps, 'root-id')`
 * - Edge extras: `{ packageId, dependsOnPackageId }`
 * - Nested: `{ packageId, dependsOn: PackageDependency[] }`
 */
export function detectDependencyCycles(
  deps: readonly PackageDependency[],
  rootPackageId?: string
): string[] | null {
  const edges: DependencyEdge[] = []

  for (const dep of deps) {
    if (!dep.packageId) continue
    if (rootPackageId) {
      edges.push({ from: rootPackageId, to: dep.packageId })
    }
    const to = (dep as { dependsOnPackageId?: string }).dependsOnPackageId
    if (typeof to === 'string' && to.length > 0) {
      edges.push({ from: dep.packageId, to })
    }
    const nested = (dep as { dependsOn?: readonly PackageDependency[] }).dependsOn
    if (Array.isArray(nested)) {
      for (const child of nested) {
        if (child?.packageId) edges.push({ from: dep.packageId, to: child.packageId })
      }
    }
  }

  return detectDependencyCyclesFromGraph(edges)
}
