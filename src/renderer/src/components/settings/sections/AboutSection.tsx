import { version } from '../../../../../../package.json'
import React, { useState } from 'react'
import { SettingsSectionChrome, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'

export interface AboutSectionProps {
  matchingIds: Set<string> | null
}

function readRuntimeVersions(): {
  electron?: string
  chrome?: string
  node?: string
} {
  try {
    const versions = window.electron?.process?.versions
    if (!versions) return {}
    return {
      electron: versions.electron,
      chrome: versions.chrome,
      node: versions.node
    }
  } catch {
    return {}
  }
}

export const AboutSection: React.FC<AboutSectionProps> = ({ matchingIds }) => {
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)
  const [runtimeVersions] = useState(readRuntimeVersions)

  return (
    <SettingsSectionChrome
      title="About"
      description="Application version and runtime build information."
    >
      <SettingsRow id="about-app" visible={show('about-app')}>
        <div className="flex flex-col gap-sm bg-background-field border border-border-subtle rounded-md p-md">
          <div className="flex flex-col gap-2xs">
            <span className="text-sm font-bold text-text-primary">VersAI</span>
            <span className="text-[11px] text-text-muted">
              A modern intelligent worship presentation system.
            </span>
          </div>
          <div className="flex flex-col gap-2xs text-[11px] text-text-secondary font-mono">
            <span>App version: {version}</span>
            {runtimeVersions.electron ? <span>Electron: {runtimeVersions.electron}</span> : null}
            {runtimeVersions.chrome ? <span>Chromium: {runtimeVersions.chrome}</span> : null}
            {runtimeVersions.node ? <span>Node: {runtimeVersions.node}</span> : null}
          </div>
        </div>
      </SettingsRow>
    </SettingsSectionChrome>
  )
}
