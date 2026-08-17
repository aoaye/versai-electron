import { useOutputStore } from '../stores/outputStore'

/** Sole writer for live output text shown on audience/stage/stream surfaces. */
export function syncLiveOutputText(text: string): void {
  useOutputStore.getState().setLiveOutputText(text)
}
