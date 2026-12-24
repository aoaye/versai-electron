import { useServiceFlowStore } from '../stores/serviceFlowStore'
import { insertAgendaItems, type AgendaAddPlan } from './addToAgendaBuilders'

export const AGENDA_CHANGED =
  'Agenda changed. Pending additions were canceled. Try again in the current Agenda.'

export interface CommitAgendaPlanDeps {
  isCurrent: () => boolean
  markDirty: () => void
  selectItem: (id: string) => void
}

export function captureAgendaGuard(): () => boolean {
  const epoch = useServiceFlowStore.getState().planEpoch
  return () => epoch === useServiceFlowStore.getState().planEpoch
}

// Reserve distinct timestamps before asynchronous fitting, which embeds row IDs in slides.
let lastStamp = 0
export function nextAgendaStamp(): number {
  lastStamp = Math.max(Date.now(), lastStamp + 1)
  return lastStamp
}

export function commitAgendaPlan(plan: AgendaAddPlan, deps: CommitAgendaPlanDeps): boolean {
  if (!deps.isCurrent()) return false
  const flow = useServiceFlowStore.getState()
  if (flow.items.some((item) => item.id === plan.item.id)) return false
  const select = plan.select === 'always' || (plan.select === 'if-empty' && flow.items.length === 0)
  flow.commitDraft({
    items: insertAgendaItems(flow.items, flow.activeId, plan.item, plan.insert),
    slidesByItemId: { ...flow.slidesByItemId, [plan.item.id]: plan.slides },
    activeId: select ? plan.item.id : flow.activeId
  })
  deps.markDirty()
  if (select) deps.selectItem(plan.item.id)
  return true
}
