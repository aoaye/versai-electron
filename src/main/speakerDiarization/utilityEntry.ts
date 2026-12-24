import { parentPort } from 'node:worker_threads'
import { getUtilityParentPort, unwrapUtilityMessage } from '../ml/utilityEntryPort'
import { runSherpaDiarizationInProcess } from './sherpaSpeakerDiarizationRunner'
import { splitVoiceTurns } from './voiceSplitWorker'
import type { HostToUtility, UtilityToHost } from './utilityProtocol'

const port = getUtilityParentPort<HostToUtility, UtilityToHost>(parentPort)

function send(message: UtilityToHost): void {
  port?.postMessage(message)
}

port?.on('message', (event) => {
  const payload = unwrapUtilityMessage<HostToUtility>(event)
  void handle(payload)
})

async function handle(message: HostToUtility): Promise<void> {
  if (!message || typeof message !== 'object' || !('type' in message)) return

  if (message.type === 'stop') {
    send({ type: 'stopped' })
    return
  }

  if (message.type === 'split' || message.type === 'run') {
    try {
      if (message.type === 'split') {
        const groups = await splitVoiceTurns(message.input)
        send({ type: 'split-result', requestId: message.requestId, groups })
        return
      }
      const result = await runSherpaDiarizationInProcess(message.input, {
        modelPaths: message.options.modelPaths,
        recordingsDir: message.options.recordingsDir,
        worshipSpans: message.options.worshipSpans,
        clusteringThreshold: message.options.clusteringThreshold,
        minDurationOn: message.options.minDurationOn,
        minDurationOff: message.options.minDurationOff,
        numClusters: message.options.numClusters,
        extractCentroids: message.options.extractCentroids
      })
      send({
        type: 'result',
        requestId: message.requestId,
        output: result.output,
        centroids: result.centroids,
        usedFallback: result.usedFallback
      })
    } catch (error: unknown) {
      const aborted = error instanceof Error && error.name === 'AbortError'
      send({
        type: 'error',
        requestId: message.requestId,
        message:
          message.type === 'split'
            ? 'Voice analysis failed'
            : error instanceof Error
              ? error.message
              : String(error),
        aborted
      })
    }
  }
}
