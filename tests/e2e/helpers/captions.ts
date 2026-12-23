import type { ElectronApplication } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
export async function chooseCaptions(app: ElectronApplication, fixture: string): Promise<void> {
  await writeFile(
    fixture,
    '1\n00:00:00,000 --> 00:00:02,000\nMorning light\nAcross the hills\n\n2\n00:00:02,000 --> 00:00:04,000\nVoices rise\nWe sing together\n'
  )
  await chooseFixture(app, fixture)
}
export async function chooseFixture(app: ElectronApplication, fixture: string): Promise<void> {
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, fixture)
}
