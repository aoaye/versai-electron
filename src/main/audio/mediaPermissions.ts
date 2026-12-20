import { dialog, session, type PermissionRequest, type WebContents } from 'electron'
import { getMainWindow } from '../windowManager'

function isOperatorWindow(webContents: WebContents): boolean {
  const main = getMainWindow()
  return Boolean(main && !main.isDestroyed() && webContents.id === main.webContents.id)
}

function mediaTypesOf(details: PermissionRequest): string[] {
  if ('mediaTypes' in details && Array.isArray(details.mediaTypes)) {
    return details.mediaTypes
  }
  return []
}

function isCameraPermission(permission: string, mediaTypes: readonly string[]): boolean {
  return permission === 'camera' || mediaTypes.includes('video')
}

function isOperatorAudioPermission(permission: string, mediaTypes: readonly string[]): boolean {
  if (permission === 'microphone') return true
  return permission === 'media' && mediaTypes.includes('audio') && !mediaTypes.includes('video')
}

function isOperatorAudioCheck(permission: string, mediaType?: string): boolean {
  if (permission === 'microphone') return true
  if (permission !== 'media') return false
  return mediaType === 'audio'
}

/**
 * Fail-closed media policy. Unknown permissions are denied; Chromium defaults
 * are not preserved once this handler is installed.
 */
export function decideMediaPermissionRequest(input: {
  isOperator: boolean
  permission: string
  mediaTypes: readonly string[]
}): boolean {
  if (isCameraPermission(input.permission, input.mediaTypes)) return false
  if (!input.isOperator) return false
  return isOperatorAudioPermission(input.permission, input.mediaTypes)
}

export function decideMediaPermissionCheck(input: {
  isOperator: boolean
  permission: string
  mediaType?: string
}): boolean {
  if (input.permission === 'camera' || input.mediaType === 'video') return false
  if (!input.isOperator) return false
  return isOperatorAudioCheck(input.permission, input.mediaType)
}

/**
 * Allow microphone capture from the operator window only. Prompt for video-only preview. Output
 * windows, and any permission this policy does not explicitly allow are denied.
 */
export function installMediaPermissionHandler(): void {
  session.defaultSession.setPermissionRequestHandler(
    (webContents, permission, callback, details) => {
      const types = mediaTypesOf(details)
      if (
        permission === 'media' &&
        types.length === 1 &&
        types[0] === 'video' &&
        details.isMainFrame &&
        isOperatorWindow(webContents) &&
        details.requestingUrl === webContents.getURL()
      ) {
        void dialog
          .showMessageBox(getMainWindow()!, {
            type: 'question',
            message: 'Allow a camera preview in VersAI?',
            detail: 'Video only. Sending video to an output requires another action.',
            buttons: ['Cancel', 'Allow preview'],
            defaultId: 0,
            cancelId: 0
          })
          .then(
            ({ response }) =>
              callback(
                response === 1 &&
                  !webContents.isDestroyed() &&
                  isOperatorWindow(webContents) &&
                  details.requestingUrl === webContents.getURL()
              ),
            () => callback(false)
          )
        return
      }
      callback(
        decideMediaPermissionRequest({
          isOperator: isOperatorWindow(webContents),
          permission,
          mediaTypes: mediaTypesOf(details)
        })
      )
    }
  )

  session.defaultSession.setPermissionCheckHandler(
    (webContents, permission, _requestingOrigin, details) => {
      return decideMediaPermissionCheck({
        isOperator: Boolean(webContents && isOperatorWindow(webContents)),
        permission,
        mediaType: details.mediaType
      })
    }
  )
}
