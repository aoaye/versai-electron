import { useLayoutEffect, useRef, useState } from 'react'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'
import { getDocumentAdapter } from '../documents/registry'
import { finalizeDocumentSessionClose } from '../documents/documentSessionLifecycle'
import { useUnsavedChangesGuard } from './useUnsavedChangesGuard'
import type { UnsavedChangesDialogProps } from '../components/workspace/dialogs/UnsavedChangesDialog'

import type { DocumentSessionRecord } from '../../../shared/documentSession'

function dirtyDocuments(): DocumentSessionRecord[] {
  return Object.values(useDocumentWorkspaceStore.getState().sessions).filter(
    (session) => session.isDirty
  )
}

interface ExitOptions {
  planDirty: () => boolean
  savePlan: () => Promise<boolean>
  blocked: () => boolean
}

export function useOperatorExit(options: ExitOptions): {
  dialog: UnsavedChangesDialogProps
  canRestart: () => boolean
} {
  const latest = useRef(options)
  const [request, setRequest] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const saving = useRef(false)
  const sessions = useDocumentWorkspaceStore((state) => state.sessions)
  const documents = Object.values(sessions).filter((doc) => doc.isDirty)
  const plan = options.planDirty()
  const approve = useUnsavedChangesGuard(plan || documents.length > 0)
  useLayoutEffect(() => {
    latest.current = options
  })
  const canRestart = (): boolean => !saving.current && isClean()
  const isClean = (): boolean =>
    !latest.current.blocked() && !latest.current.planDirty() && !dirtyDocuments().length
  useLayoutEffect(
    () =>
      window.api.window.onExitRequested((id) => {
        if (latest.current.blocked()) {
          window.api.window.resolveExit(id, false)
        } else if (isClean()) {
          window.api.window.resolveExit(id, true)
        } else {
          setError('')
          setRequest(id)
        }
      }),
    []
  )
  const finish = (allow: boolean): void => {
    if (request === null || saving.current) return
    if (allow && latest.current.blocked()) {
      setError('A save is in progress. Wait for it to finish and try again.')
      return
    }
    if (allow) approve()
    setRequest(null)
    window.api.window.resolveExit(request, allow)
  }
  const save = async (): Promise<void> => {
    if (saving.current) return
    saving.current = true
    setBusy(true)
    setError('')
    let complete = false
    try {
      // Library saves may reconcile linked slides. Persist the plan last.
      for (const doc of dirtyDocuments()) {
        if (latest.current.blocked()) return
        if (!(await getDocumentAdapter(doc.kind).save(doc.id))) return
      }
      if (latest.current.planDirty() && !(await latest.current.savePlan())) return
      complete = isClean()
    } catch {
      complete = false
    } finally {
      saving.current = false
      setBusy(false)
      if (complete) finish(true)
      else setError('Could not finish saving. Cancel to review your changes or try saving again.')
    }
  }
  const discard = async (): Promise<void> => {
    if (request === null || saving.current) return
    if (latest.current.blocked()) {
      setError('A save is in progress. Wait for it to finish and try again.')
      return
    }
    saving.current = true
    setBusy(true)
    setError('')
    try {
      for (const doc of dirtyDocuments()) {
        finalizeDocumentSessionClose(doc.id, 'discarded')
      }
      try {
        await window.api?.project?.discardAutosave?.()
      } catch {
        // Best-effort cleanup before exit
      }
    } finally {
      saving.current = false
      setBusy(false)
    }
    finish(true)
  }
  return {
    canRestart,
    dialog: {
      isOpen: request !== null,
      title: 'Save before closing?',
      exitItems: [...(plan ? ['Service plan'] : []), ...documents.map((doc) => doc.title)],
      busy,
      error,
      onClose: () => finish(false),
      onDiscard: () => {
        void discard()
      },
      onSave: save
    }
  }
}
