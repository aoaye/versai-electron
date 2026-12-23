import { EventEmitter } from 'node:events'
import { session, dialog } from 'electron'
import {
  decideMediaPermissionCheck,
  decideMediaPermissionRequest,
  installMediaPermissionHandler
} from '../../../src/main/audio/mediaPermissions'
import { getMainWindow } from '../../../src/main/windowManager'

jest.mock('electron', () => ({
  dialog: { showMessageBox: jest.fn() },
  session: {
    defaultSession: {
      setPermissionRequestHandler: jest.fn(),
      setPermissionCheckHandler: jest.fn()
    }
  }
}))

jest.mock('../../../src/main/windowManager', () => ({
  getMainWindow: jest.fn()
}))

const getMainWindowMock = getMainWindow as jest.Mock

describe('media permission policy', () => {
  it('allows operator-window audio and denies camera and output windows', () => {
    expect(
      decideMediaPermissionRequest({
        isOperator: true,
        permission: 'media',
        mediaTypes: ['audio']
      })
    ).toBe(true)
    expect(
      decideMediaPermissionRequest({
        isOperator: true,
        permission: 'media',
        mediaTypes: ['video']
      })
    ).toBe(false)
    expect(
      decideMediaPermissionRequest({
        isOperator: true,
        permission: 'camera',
        mediaTypes: []
      })
    ).toBe(false)
    expect(
      decideMediaPermissionRequest({
        isOperator: true,
        permission: 'media',
        mediaTypes: []
      })
    ).toBe(false)
    expect(
      decideMediaPermissionRequest({
        isOperator: false,
        permission: 'media',
        mediaTypes: ['audio']
      })
    ).toBe(false)
  })

  it('denies unknown operator permissions instead of granting them', () => {
    expect(
      decideMediaPermissionRequest({
        isOperator: true,
        permission: 'clipboard-read',
        mediaTypes: []
      })
    ).toBe(false)
    expect(
      decideMediaPermissionCheck({
        isOperator: true,
        permission: 'notifications'
      })
    ).toBe(false)
    expect(
      decideMediaPermissionCheck({
        isOperator: true,
        permission: 'media',
        mediaType: 'audio'
      })
    ).toBe(true)
  })

  it('denies non-media permissions on output windows', () => {
    expect(
      decideMediaPermissionRequest({
        isOperator: false,
        permission: 'display-capture',
        mediaTypes: []
      })
    ).toBe(false)
    expect(
      decideMediaPermissionCheck({
        isOperator: false,
        permission: 'geolocation'
      })
    ).toBe(false)
  })

  it('installs handlers that grant operator audio and deny camera and unknown permissions', () => {
    getMainWindowMock.mockReturnValue({
      isDestroyed: () => false,
      webContents: { id: 1 }
    })
    installMediaPermissionHandler()

    const requestHandler = (session.defaultSession.setPermissionRequestHandler as jest.Mock).mock
      .calls[0][0] as (
      webContents: { id: number },
      permission: string,
      callback: (allow: boolean) => void,
      details: { mediaTypes?: string[] }
    ) => void
    const checkHandler = (session.defaultSession.setPermissionCheckHandler as jest.Mock).mock
      .calls[0][0] as (
      webContents: { id: number } | null,
      permission: string,
      origin: string,
      details: { mediaType?: string }
    ) => boolean

    const operator = { id: 1 }
    const output = { id: 2 }
    const callback = jest.fn()

    requestHandler(operator, 'media', callback, { mediaTypes: ['audio'] })
    expect(callback).toHaveBeenLastCalledWith(true)

    requestHandler(operator, 'camera', callback, {})
    expect(callback).toHaveBeenLastCalledWith(false)

    requestHandler(operator, 'clipboard-read', callback, {})
    expect(callback).toHaveBeenLastCalledWith(false)

    requestHandler(output, 'media', callback, { mediaTypes: ['audio'] })
    expect(callback).toHaveBeenLastCalledWith(false)

    expect(checkHandler(operator, 'media', '', { mediaType: 'audio' })).toBe(true)
    expect(checkHandler(operator, 'media', '', { mediaType: 'video' })).toBe(false)
    expect(checkHandler(operator, 'notifications', '', {})).toBe(false)
    expect(checkHandler(output, 'media', '', { mediaType: 'audio' })).toBe(false)
  })
})

it('only exposes camera labels to the approving main document and rejects grants across reload', async () => {
  const url = 'file:///operator/index.html'
  const operator = Object.assign(new EventEmitter(), {
    id: 1,
    isDestroyed: () => false,
    mainFrame: {},
    getURL: () => url
  })
  getMainWindowMock.mockReturnValue({ isDestroyed: () => false, webContents: operator })
  installMediaPermissionHandler()
  const request = (session.defaultSession.setPermissionRequestHandler as jest.Mock).mock.calls.at(
    -1
  )[0]
  const check = (session.defaultSession.setPermissionCheckHandler as jest.Mock).mock.calls.at(-1)[0]
  const details = {
    mediaType: 'video',
    mediaTypes: ['video'],
    isMainFrame: true,
    requestingUrl: url
  }
  const dialogMock = dialog.showMessageBox as jest.Mock
  dialogMock.mockResolvedValue({ response: 1 })
  const callback = jest.fn()
  expect(check(operator, 'media', '', details)).toBe(false)
  request(operator, 'media', callback, details)
  await Promise.resolve()
  expect(callback).toHaveBeenLastCalledWith(true)
  expect(check(operator, 'media', '', details)).toBe(true)
  expect(check(operator, 'media', '', { ...details, isMainFrame: false })).toBe(false)
  expect(check(operator, 'media', '', { ...details, requestingUrl: 'file:///other' })).toBe(false)
  expect(check({ id: 2 }, 'media', '', details)).toBe(false)
  request(operator, 'media', callback, details)
  operator.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false })
  await Promise.resolve()
  expect(callback).toHaveBeenLastCalledWith(false)
  expect(check(operator, 'media', '', details)).toBe(false)
  expect(dialogMock).toHaveBeenCalledTimes(2)
})
