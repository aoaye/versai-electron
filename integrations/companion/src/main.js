/**
 * Bitfocus Companion module entrypoint (VRS-233).
 * Requires `@companion-module/base` when loaded inside Companion.
 */

const { MANIFEST, VersaiLocalControlClient, streamDeckNativePluginClaimed } = require('./client')

const UpgradeScripts = [
  // Identity migration for registry/manifest v1 — future scripts report removed commands.
  function upgradeV1(_context, props) {
    return {
      updatedConfig: null,
      updatedActions: props.actions,
      updatedFeedbacks: props.feedbacks
    }
  }
]

function loadCompanionBase() {
  try {
    return require('@companion-module/base')
  } catch (err) {
    throw new Error(
      'This package is a Bitfocus Companion module. Install dependencies with npm install inside integrations/companion (needs @companion-module/base), then load it from Companion → Developer → Modules.'
    )
  }
}

function createModuleClass() {
  const { InstanceBase, InstanceStatus, runEntrypoint } = loadCompanionBase()

  class VersaiLocalControlInstance extends InstanceBase {
    constructor(internal) {
      super(internal)
      this.client = null
      this.unsubscribeFeedback = null
    }

    async init(config) {
      this.config = config
      this.updateActions()
      this.updateFeedbacks()
      this.updateVariableDefinitions()
      this.setPresetDefinitions(this.buildPresets())
      await this.connectClient()
    }

    async destroy() {
      if (this.unsubscribeFeedback) this.unsubscribeFeedback()
      if (this.client) this.client.close()
      this.client = null
    }

    async configUpdated(config) {
      this.config = config
      if (this.client) this.client.close()
      await this.connectClient()
    }

    getConfigFields() {
      return [
        {
          type: 'static-text',
          id: 'info',
          width: 12,
          label: 'VersAI Local Control',
          value:
            'Connect to VersAI Settings → Local Control. Stream Deck works through Companion only — this is not a native Elgato plugin.'
        },
        {
          type: 'textinput',
          id: 'host',
          label: 'Host',
          width: 6,
          default: '127.0.0.1'
        },
        {
          type: 'number',
          id: 'port',
          label: 'Port',
          width: 6,
          min: 1024,
          max: 65535,
          default: MANIFEST.defaultPort
        },
        {
          type: 'textinput',
          id: 'pairingCode',
          label: 'Pairing code (one-shot)',
          width: 6,
          default: ''
        },
        {
          type: 'textinput',
          id: 'token',
          label: 'Bearer token (after first pair)',
          width: 6,
          default: ''
        }
      ]
    }

    async connectClient() {
      try {
        this.updateStatus(InstanceStatus.Connecting)
        this.client = new VersaiLocalControlClient({
          host: this.config.host || '127.0.0.1',
          port: Number(this.config.port) || MANIFEST.defaultPort,
          pairingCode: this.config.pairingCode || null,
          token: this.config.token || null,
          clientName: 'companion-module'
        })
        await this.client.connect()
        if (this.unsubscribeFeedback) this.unsubscribeFeedback()
        this.unsubscribeFeedback = this.client.onFeedback((vars) => {
          const entries = {}
          for (const [key, value] of Object.entries(vars)) {
            entries[key] = value == null ? '' : String(value)
          }
          this.setVariableValues(entries)
          this.checkFeedbacks()
        })
        await this.client.subscribeAll()
        this.updateStatus(InstanceStatus.Ok)
      } catch (err) {
        this.updateStatus(InstanceStatus.ConnectionFailure, String(err?.message || err))
      }
    }

    updateActions() {
      const actions = {}
      for (const action of MANIFEST.actions) {
        actions[action.id] = {
          name: action.title,
          description: action.description,
          options: [
            {
              type: 'textinput',
              id: 'targetId',
              label: 'Target id (required when applicable)',
              default: ''
            }
          ],
          callback: async (event) => {
            if (!this.client) return
            const result = await this.client.sendCommand(action.commandId, {
              targetId: event.options?.targetId || null
            })
            if (result && result.ok === false) {
              this.log('warn', `${action.id}: ${result.code || 'failed'} ${result.message || ''}`)
            }
          }
        }
      }
      this.setActionDefinitions(actions)
    }

    updateFeedbacks() {
      const feedbacks = {}
      for (const feedback of MANIFEST.feedbacks) {
        feedbacks[feedback.id] = {
          type: 'boolean',
          name: feedback.title,
          description: `Authoritative ${feedback.eventId}`,
          defaultStyle: { bgcolor: 0x004400, color: 0xffffff },
          options: [
            {
              type: 'textinput',
              id: 'equals',
              label: 'Equals (optional)',
              default: ''
            }
          ],
          callback: (event) => {
            const value = this.client?.variables?.[feedback.variableId]
            const expect = event.options?.equals
            if (expect == null || expect === '') return value != null && value !== ''
            return String(value) === String(expect)
          }
        }
      }
      this.setFeedbackDefinitions(feedbacks)
    }

    updateVariableDefinitions() {
      this.setVariableDefinitions(
        MANIFEST.variables.map((variable) => ({
          variableId: variable.id,
          name: variable.title
        }))
      )
    }

    buildPresets() {
      return MANIFEST.presets.map((preset) => {
        const steps = []
        if (preset.actionId) {
          steps.push({
            type: 'action',
            actionId: preset.actionId,
            options: {}
          })
        }
        return {
          type: 'button',
          category: preset.page,
          name: preset.title,
          style: {
            text: preset.text || preset.title,
            size: '14',
            color: 0xffffff,
            bgcolor: 0x000000
          },
          steps: steps.length ? [{ down: steps, up: [] }] : [{ down: [], up: [] }],
          feedbacks: preset.feedbackId ? [{ feedbackId: preset.feedbackId, options: {} }] : []
        }
      })
    }
  }

  return { VersaiLocalControlInstance, runEntrypoint }
}

const exported = {
  MANIFEST,
  UpgradeScripts,
  streamDeckNativePluginClaimed,
  createModuleClass,
  VersaiLocalControlClient: require('./client').VersaiLocalControlClient,
  buildActionList: require('./client').buildActionList,
  buildFeedbackList: require('./client').buildFeedbackList,
  buildPresetList: require('./client').buildPresetList
}

module.exports = exported

// Companion injects MODULE_MANIFEST when loading the module. Do not start the
// IPC entrypoint during unit tests or plain `require()` after npm install.
if (process.env.MODULE_MANIFEST) {
  try {
    const { VersaiLocalControlInstance, runEntrypoint } = createModuleClass()
    runEntrypoint(VersaiLocalControlInstance, UpgradeScripts)
  } catch (err) {
    exported.loadError = String(err?.message || err)
  }
}
