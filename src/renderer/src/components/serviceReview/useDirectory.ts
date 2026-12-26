import { useEffect, useState } from 'react'
import { personSchema, type Person } from '../../../../shared/speakerIdentity'
export type PersonSummary = Pick<Person, 'id' | 'displayName' | 'role' | 'status'> &
  Partial<Pick<Person, 'updatedAt' | 'deletionGeneration'>>
const directorySchema = personSchema
  .pick({ id: true, displayName: true, role: true, status: true })
  .extend({
    updatedAt: personSchema.shape.updatedAt.optional(),
    deletionGeneration: personSchema.shape.deletionGeneration.optional()
  })
  .strip()
  .array()

type Directory = { status: 'loading' | 'error' } | { status: 'ready'; people: PersonSummary[] }

export function useDirectory(
  props: { mode: 'legacy'; persons: Person[] } | { mode: 'archive' }
): [Directory, () => void] {
  const [attempt, setAttempt] = useState(0)
  const [directory, setDirectory] = useState<Directory>({ status: 'loading' })
  useEffect(() => {
    if (props.mode !== 'archive') return
    let current = true
    async function load(): Promise<void> {
      try {
        const response = await window.api.speakerIdentity.listPersons()
        const result = response.success && directorySchema.safeParse(response.data)
        if (current)
          setDirectory(
            result && result.success
              ? { status: 'ready', people: result.data }
              : { status: 'error' }
          )
      } catch {
        if (current) setDirectory({ status: 'error' })
      }
    }
    void load()
    return () => {
      current = false
    }
  }, [attempt, props.mode])
  return [
    props.mode === 'legacy' ? { status: 'ready', people: props.persons } : directory,
    () => {
      setDirectory({ status: 'loading' })
      setAttempt((n) => n + 1)
    }
  ]
}

export function filterPeople(people: PersonSummary[], term: string): PersonSummary[] {
  return people.filter(
    (person) =>
      person.displayName.toLowerCase().includes(term) || person.id.toLowerCase().includes(term)
  )
}
