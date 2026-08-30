/** Deep clone for plain template JSON (Jest node envs may lack structuredClone). */
export function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}
