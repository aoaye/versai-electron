import React, { useState } from 'react'
import { ChatText, X } from '@phosphor-icons/react'
import { useSettingsStore } from '../../stores'
import { applyStageRuntimeSnapshot, useStageRuntimeStore } from '../../stores/stageRuntimeStore'
import { recordStageOperatorAction } from '../../live/serviceEventInstrumentation'
import { Badge, Button, Popover, Switch, Textarea } from '../ui'

export interface StageMessagePopoverProps {
  collapsed?: boolean
  onNotify: (message: string, type?: 'success' | 'warning' | 'info' | 'danger') => void
}

/**
 * Live workspace popover for sending, updating, and clearing temporary
 * Stage Confidence operator alerts without opening Settings.
 */
export const StageMessagePopover: React.FC<StageMessagePopoverProps> = ({
  collapsed = false,
  onNotify
}) => {
  const [isOpen, setIsOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [targets, setTargets] = useState<Set<string> | 'all'>('all')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const stageProfiles = useSettingsStore((s) => s.stageProfiles)
  const stageRoutes = useSettingsStore((s) => s.stageRoutes)
  const activeMessage = useStageRuntimeStore((s) => s.message)
  const isActive = Boolean(activeMessage?.text?.trim())

  const toggleTarget = (profileId: string): void => {
    if (targets === 'all') {
      setTargets(new Set([profileId]))
      return
    }
    const next = new Set(targets)
    if (next.has(profileId)) next.delete(profileId)
    else next.add(profileId)
    setTargets(next)
  }

  const handlePost = async (): Promise<void> => {
    const text = draft.trim()
    if (!text || isSubmitting) return

    const validProfileIds = new Set(stageProfiles.profiles.map((profile) => profile.id))
    const targetProfileIds =
      targets === 'all'
        ? ('all' as const)
        : Array.from(targets).filter((id) => validProfileIds.has(id))
    if (targetProfileIds !== 'all' && targetProfileIds.length === 0) {
      onNotify('Select at least one Stage profile', 'warning')
      return
    }

    const stageRuntime = window.api?.stageRuntime
    if (!stageRuntime?.applyMessage) {
      onNotify('Stage runtime is unavailable in this session', 'warning')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await stageRuntime.applyMessage({
        type: 'post',
        text,
        targetProfileIds,
        expiresInSec: 120
      })
      if (!res?.success) {
        onNotify(res?.error?.message || 'Failed to post stage message', 'danger')
        return
      }
      if (res.data) {
        applyStageRuntimeSnapshot(res.data)
      }
      const targetLabel = targetProfileIds === 'all' ? 'all' : targetProfileIds.join(',')
      recordStageOperatorAction('stage-message', `post:${targetLabel}:${text.slice(0, 80)}`)
      setDraft('')
      const activeRouteProfileIds = new Set(
        (stageRoutes?.routes ?? []).filter((r) => r.enabled).map((r) => r.profileId)
      )
      const relevantAllIds =
        activeRouteProfileIds.size > 0
          ? activeRouteProfileIds
          : new Set([stageProfiles.activeProfileId])
      const targetedProfiles =
        targetProfileIds === 'all'
          ? stageProfiles.profiles.filter((p) => relevantAllIds.has(p.id))
          : stageProfiles.profiles.filter((p) => targetProfileIds.includes(p.id))
      const hiddenLayouts = targetedProfiles.filter(
        (p) => !p.widgets.some((w) => w.type === 'operator_message' && w.visible !== false)
      )
      if (hiddenLayouts.length > 0) {
        const names = hiddenLayouts.map((p) => p.name).join(', ')
        const verb = hiddenLayouts.length === 1 ? 'has' : 'have'
        onNotify(
          `Stage message posted, but ${names} ${verb} no visible Operator Message widget.`,
          'warning'
        )
      } else {
        onNotify('Stage message posted', 'success')
      }
    } catch {
      onNotify('Failed to post stage message', 'danger')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleClear = async (): Promise<void> => {
    if (isSubmitting) return
    const stageRuntime = window.api?.stageRuntime
    if (!stageRuntime?.applyMessage) {
      onNotify('Stage runtime is unavailable in this session', 'warning')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await stageRuntime.applyMessage({ type: 'clear' })
      if (!res?.success) {
        onNotify(res?.error?.message || 'Failed to clear stage messages', 'danger')
        return
      }
      if (res.data) {
        applyStageRuntimeSnapshot(res.data)
      }
      recordStageOperatorAction('stage-message', 'clear')
      onNotify('Stage messages cleared', 'success')
    } catch {
      onNotify('Failed to clear stage messages', 'danger')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Popover
      isOpen={isOpen}
      onClose={() => setIsOpen(false)}
      align="right"
      aria-label="Stage Operator Message"
      contentClassName="w-[296px] p-sm flex flex-col gap-sm"
      trigger={
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => setIsOpen((open) => !open)}
          title="Stage Operator Message"
          aria-label="Stage Operator Message"
          aria-expanded={isOpen}
          data-testid="stage-message-popover-trigger"
          className={`rounded-pill font-semibold flex items-center gap-xs transition-all duration-fast ${
            isActive
              ? 'text-action-accent bg-action-accent/10 font-bold'
              : 'text-text-secondary hover:text-text-primary'
          }`}
        >
          <ChatText size={13} weight="bold" />
          {!collapsed && <span>Stage Note</span>}
          {isActive ? (
            <span
              className="w-1.5 h-1.5 rounded-full bg-action-accent shrink-0"
              aria-hidden="true"
            />
          ) : null}
        </Button>
      }
    >
      <div className="flex items-center justify-between gap-xs">
        <div className="flex items-center gap-xs">
          <span className="text-xs font-bold text-text-primary">Stage Operator Message</span>
          {isActive ? (
            <Badge variant="info" size="xs">
              Live
            </Badge>
          ) : null}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => setIsOpen(false)}
          aria-label="Close Stage Message popover"
          className="h-6 w-6 text-text-muted hover:text-text-primary"
        >
          <X size={12} weight="bold" />
        </Button>
      </div>

      {isActive && activeMessage ? (
        <div
          className="rounded-md border border-border-subtle bg-background-secondary px-xs py-2xs text-2xs text-text-secondary"
          data-testid="stage-message-active-banner"
        >
          <span className="font-semibold text-text-primary">Active: </span>
          <span>{activeMessage.text}</span>
        </div>
      ) : null}

      <Textarea
        aria-label="Stage message text"
        className="min-h-[68px] text-xs"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Send temporary alert to Stage displays…"
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault()
            void handlePost()
          }
        }}
      />

      <div className="flex flex-col gap-2xs">
        <label className="flex items-center gap-xs text-2xs text-text-secondary">
          <Switch
            checked={targets === 'all'}
            onCheckedChange={(checked) => setTargets(checked ? 'all' : new Set())}
            aria-label="Target all Stage profiles"
            className="scale-75 origin-right"
          />
          All Stage profiles
        </label>
        {targets !== 'all' &&
          stageProfiles.profiles.map((profile) => (
            <label
              key={profile.id}
              className="flex items-center gap-xs text-2xs text-text-secondary pl-sm"
            >
              <Switch
                checked={targets.has(profile.id)}
                onCheckedChange={() => toggleTarget(profile.id)}
                aria-label={`Target ${profile.name}`}
                className="scale-75 origin-right"
              />
              {profile.name}
            </label>
          ))}
      </div>

      <div className="flex items-center justify-end gap-xs pt-2xs border-t border-border-subtle">
        <Button
          type="button"
          size="xs"
          variant="ghost"
          disabled={isSubmitting}
          onClick={() => void handleClear()}
        >
          Clear
        </Button>
        <Button
          type="button"
          size="xs"
          variant="primary"
          disabled={!draft.trim() || isSubmitting}
          onClick={() => void handlePost()}
        >
          Post message
        </Button>
      </div>
    </Popover>
  )
}
