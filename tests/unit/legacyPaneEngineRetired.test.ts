/**
 * Guard: legacy fixed-pane shell must stay deleted (VRS-197).
 */
import fs from 'node:fs'
import path from 'node:path'

const repoRoot = path.resolve(__dirname, '../..')

describe('legacy pane engine retirement (VRS-197)', () => {
  it('does not keep WorkspaceLayout, paneLayout, or LeftPanelStack source files', () => {
    const deleted = [
      'src/renderer/src/components/ui/WorkspaceLayout.tsx',
      'src/renderer/src/components/ui/paneLayout.ts',
      'src/renderer/src/components/workspace/LeftPanelStack.tsx'
    ]
    for (const rel of deleted) {
      expect(fs.existsSync(path.join(repoRoot, rel))).toBe(false)
    }
  })

  it('does not export WorkspaceLayout from the UI barrel', () => {
    const barrel = fs.readFileSync(
      path.join(repoRoot, 'src/renderer/src/components/ui/index.ts'),
      'utf8'
    )
    expect(barrel).not.toMatch(/WorkspaceLayout/)
  })

  it('settingsStore no longer exposes live panelStates / left-panel writers', () => {
    const store = fs.readFileSync(
      path.join(repoRoot, 'src/renderer/src/stores/settingsStore.ts'),
      'utf8'
    )
    expect(store).not.toMatch(/updatePanelStates\s*:/)
    expect(store).not.toMatch(/setLeftPanelOrder\s*:/)
    expect(store).not.toMatch(/setLeftPanelCollapsed\s*:/)
  })
})
