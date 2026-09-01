import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Button, useToast } from '../../ui'
import { SettingsSectionChrome, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'
import { useEntitlementStore } from '../../../stores/entitlementStore'
import {
  FIXTURE_ENTITLEMENT_SCENARIOS,
  canSelfManageBilling,
  formatEntitlementLifecycleLabel,
  formatEntitlementOperationalLabel,
  formatTimestampMs,
  isEstimatedUsage,
  resolveEntitlementOperationalState,
  type FixtureEntitlementScenario
} from '../../../../../shared/entitlements'
import { formatCapabilityLockMessage } from '../../../../../shared/capabilities/enforce'
import { explainCapabilityDecision } from '../../../../../shared/capabilities/enforce'

export interface AccountSectionProps {
  matchingIds: Set<string> | null
}

function contextLine(label: string, value: string | null): React.ReactNode {
  return (
    <div className="flex gap-xs text-[11px]">
      <span className="text-text-muted w-24 shrink-0">{label}</span>
      <span className="text-text-secondary font-mono break-all">{value ?? '—'}</span>
    </div>
  )
}

export const AccountSection: React.FC<AccountSectionProps> = ({ matchingIds }) => {
  const { toast } = useToast()
  const snapshot = useEntitlementStore((s) => s.snapshot)
  const hydrated = useEntitlementStore((s) => s.hydrated)
  const receivedAtMs = useEntitlementStore((s) => s.receivedAtMs)
  const [refreshBusy, setRefreshBusy] = useState(false)
  const [manageBusy, setManageBusy] = useState(false)
  const [fixtureBusy, setFixtureBusy] = useState(false)
  const [fixturesAllowed, setFixturesAllowed] = useState(false)
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)

  useEffect(() => {
    let cancelled = false
    void window.api.entitlements.fixturesAllowed?.().then((res) => {
      if (cancelled || !res.success) return
      setFixturesAllowed(res.data === true)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const denied = useMemo(() => {
    return Object.values(snapshot.decisions)
      .filter((d) => d.outcome !== 'ALLOWED')
      .slice(0, 24)
  }, [snapshot.decisions])

  const refresh = useCallback(async () => {
    setRefreshBusy(true)
    try {
      const res = await window.api.entitlements.refresh()
      if (!res.success) {
        toast(res.error?.message ?? 'Refresh failed', 'danger')
        return
      }
      if (res.data) useEntitlementStore.getState().setSnapshot(res.data)
      toast('Entitlements refreshed', 'success')
    } finally {
      setRefreshBusy(false)
    }
  }, [toast])

  const openManage = useCallback(async () => {
    const url = snapshot.product.manageUrl
    if (!url || !canSelfManageBilling(snapshot.product)) return
    setManageBusy(true)
    try {
      const res = await window.api.app.openExternal(url)
      if (!res.success) {
        toast(res.error?.message ?? 'Could not open manage link', 'danger')
      }
    } finally {
      setManageBusy(false)
    }
  }, [snapshot.product, toast])

  const applyFixture = useCallback(
    async (scenario: FixtureEntitlementScenario) => {
      setFixtureBusy(true)
      try {
        const res = await window.api.entitlements.setFixtureScenario(scenario)
        if (!res.success) {
          toast(res.error?.message ?? 'Fixture scenario failed', 'danger')
          return
        }
        if (res.data) useEntitlementStore.getState().setSnapshot(res.data)
      } finally {
        setFixtureBusy(false)
      }
    },
    [toast]
  )

  const lifecycleLabel = formatEntitlementLifecycleLabel(snapshot.product.lifecycle)
  const nowMs = receivedAtMs > 0 ? receivedAtMs : (snapshot.issuedAtMs ?? 0)
  const operational = resolveEntitlementOperationalState(snapshot, nowMs)
  const statusLabel = formatEntitlementOperationalLabel(operational)

  return (
    <SettingsSectionChrome
      title="Account"
      description="Plan status, entitlement freshness, offline deadline, and capability reasons. No checkout in the desktop app."
    >
      <SettingsRow id="account-plan" visible={show('account-plan')}>
        <div
          className="flex flex-col gap-sm bg-background-field border border-border-subtle rounded-md p-md"
          data-testid="account-plan-status"
          data-lifecycle={snapshot.product.lifecycle}
          data-entitlement-status={snapshot.status}
          data-operational={operational}
        >
          <div className="flex flex-col gap-2xs">
            <span className="text-sm font-bold text-text-primary">
              {snapshot.product.displayName}
            </span>
            <span
              className="text-[11px] text-text-secondary"
              aria-label={`Lifecycle ${lifecycleLabel}, status ${statusLabel}`}
            >
              Lifecycle: {lifecycleLabel}
              <span className="text-text-muted"> · </span>
              Status: {statusLabel}
              {!hydrated ? <span className="text-text-muted"> · Loading…</span> : null}
            </span>
            {snapshot.product.description ? (
              <span className="text-[11px] text-text-muted">{snapshot.product.description}</span>
            ) : null}
          </div>

          <div className="flex flex-col gap-3xs" aria-label="Entitlement context">
            {contextLine('Account', snapshot.context.accountId)}
            {contextLine('Organization', snapshot.context.organizationId)}
            {contextLine('Location', snapshot.context.locationId)}
            {contextLine('Device', snapshot.context.deviceId)}
            {contextLine('Provider', snapshot.providerKind)}
            {contextLine('Catalogue', snapshot.catalogueRevision)}
          </div>

          <div
            className="flex flex-col gap-3xs text-[11px] text-text-secondary"
            aria-label="Freshness"
          >
            <span>Issued: {formatTimestampMs(snapshot.issuedAtMs, nowMs)}</span>
            <span>Refresh hint: {formatTimestampMs(snapshot.refreshAtMs, nowMs)}</span>
            <span>
              Offline valid until: {formatTimestampMs(snapshot.offlineValidUntilMs, nowMs)}
            </span>
            <span>Expires: {formatTimestampMs(snapshot.expiresAtMs, nowMs)}</span>
          </div>

          {snapshot.errorDetail ? (
            <p className="text-[11px] text-status-danger" role="alert">
              {snapshot.errorCode ? `${snapshot.errorCode}: ` : null}
              {snapshot.errorDetail}
            </p>
          ) : null}

          <div className="flex flex-wrap gap-sm">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={refreshBusy}
              onClick={() => void refresh()}
              data-testid="account-refresh-entitlements"
            >
              {refreshBusy ? 'Refreshing…' : 'Refresh entitlements'}
            </Button>
            {canSelfManageBilling(snapshot.product) ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={manageBusy}
                onClick={() => void openManage()}
                data-testid="account-manage-entitlement"
              >
                {manageBusy ? 'Opening…' : 'Manage plan'}
              </Button>
            ) : null}
          </div>
          {snapshot.product.billingManagedBy === 'organization' ? (
            <p className="text-[11px] text-text-muted" data-testid="account-org-billing-guidance">
              Billing for this plan is managed by your organization administrator. The desktop app
              does not open checkout.
            </p>
          ) : null}
        </div>
      </SettingsRow>

      <SettingsRow id="account-capabilities" visible={show('account-capabilities')}>
        <label className="text-xs font-semibold text-text-secondary">
          Unavailable capabilities
        </label>
        <p className="text-[10px] text-text-muted mb-2xs">
          Reasons come from resolved entitlement decisions — not product packaging guesses.
        </p>
        <ul
          className="flex flex-col gap-2xs max-h-48 overflow-y-auto"
          data-testid="account-denied-capabilities"
        >
          {denied.length === 0 ? (
            <li className="text-[11px] text-text-muted">
              All catalogue capabilities currently allowed.
            </li>
          ) : (
            denied.map((d) => {
              const explanation = explainCapabilityDecision(d, {
                upgradeUrl: snapshot.product.manageUrl ?? null
              })
              return (
                <li
                  key={d.key}
                  className="text-[11px] border border-border-subtle rounded-md px-sm py-2xs bg-background-field"
                  data-capability-key={d.key}
                  data-capability-reason={d.reason}
                >
                  <span className="font-mono text-text-primary">{d.key}</span>
                  <span className="text-text-muted"> — </span>
                  <span className="text-text-secondary">
                    {formatCapabilityLockMessage(explanation)}
                  </span>
                </li>
              )
            })
          )}
        </ul>
      </SettingsRow>

      <SettingsRow id="account-allowance" visible={show('account-allowance')}>
        <label className="text-xs font-semibold text-text-secondary">Usage & allowance</label>
        <p className="text-[10px] text-text-muted mb-2xs">
          Privacy-minimal meters only (quantity, unit, limit, source). Estimated/cached values never
          grant extra allowance.
        </p>
        <ul className="flex flex-col gap-2xs" data-testid="account-usage-observations">
          {snapshot.usageObservations.length === 0 ? (
            <li className="text-[11px] text-text-muted">
              No usage observations yet. Hosted metering will appear here when available.
            </li>
          ) : (
            snapshot.usageObservations.map((obs) => (
              <li
                key={`${obs.meterId}-${obs.periodStartMs}`}
                className="text-[11px] border border-border-subtle rounded-md px-sm py-2xs bg-background-field font-mono"
                data-meter-id={obs.meterId}
                data-usage-source={obs.source}
              >
                {obs.meterId}: {obs.quantity}
                {obs.unit}
                {obs.limit != null ? ` / ${obs.limit}` : ''}
                {isEstimatedUsage(obs)
                  ? ' (estimated/cached — not authoritative)'
                  : ' (authoritative)'}
              </li>
            ))
          )}
        </ul>
      </SettingsRow>

      {fixturesAllowed ? (
        <SettingsRow id="account-fixture" visible={show('account-fixture')}>
          <label className="text-xs font-semibold text-text-secondary">
            Entitlement fixture scenarios
          </label>
          <p className="text-[10px] text-text-muted mb-2xs">
            Development / QA only — hidden in packaged builds.
          </p>
          <div className="flex flex-wrap gap-2xs" data-testid="account-fixture-scenarios">
            {FIXTURE_ENTITLEMENT_SCENARIOS.map((scenario) => (
              <Button
                key={scenario}
                type="button"
                variant="ghost"
                size="sm"
                disabled={fixtureBusy}
                className="text-[10px] h-auto py-3xs"
                data-testid={`account-fixture-${scenario}`}
                data-lifecycle-scenario={scenario}
                onClick={() => void applyFixture(scenario)}
              >
                {scenario.replace(/_/g, ' ')}
              </Button>
            ))}
          </div>
        </SettingsRow>
      ) : null}
    </SettingsSectionChrome>
  )
}
