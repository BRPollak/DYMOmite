import { app, BrowserWindow, dialog, ipcMain, Menu, session, shell } from 'electron'
import { join } from 'node:path'
import { packagedUsb } from '../server/usb'
import { startServer } from './server'
import { calibration } from './calibration'

const repository = 'https://github.com/BRPollak/DYMOmite'
const external = new Set([repository, repository + '/blob/main/LICENSE'])
let window: BrowserWindow | undefined
let service: Awaited<ReturnType<typeof startServer>> | undefined

async function launch() {
  const root = app.getAppPath()
  const resources = app.isPackaged ? process.resourcesPath : join(root, 'dist-desktop')
  const local = await startServer(join(root, 'dist'), packagedUsb(join(resources, 'dymo-usb')))
  service = local
  const isolated = session.fromPartition('dymomite', { cache: false })
  isolated.setPermissionCheckHandler(() => false)
  isolated.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  isolated.webRequest.onBeforeSendHeaders((details, callback) => {
    if (new URL(details.url).origin !== local.origin) return callback({ cancel: true })
    details.requestHeaders['X-DYMOmite-Session'] = local.key
    callback({ requestHeaders: details.requestHeaders })
  })
  isolated.on('will-download', (event, item) => {
    if (item.getURL() !== local.origin + '/DYMOmite-template.xlsx') event.preventDefault()
    else item.setSaveDialogOptions({ defaultPath: join(app.getPath('downloads'), 'DYMOmite-template.xlsx') })
  })
  const screen = new BrowserWindow({
    width: 1220, height: 830, minWidth: 800, minHeight: 550, show: false,
    backgroundColor: '#f6f8fa',
    webPreferences: { session: isolated, sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false,
      preload: join(root, 'desktop/preload.cjs') },
  })
  window = screen
  const settings = calibration(app.getPath('userData'))
  ipcMain.on('roll:load', event => {
    event.returnValue = event.senderFrame === screen.webContents.mainFrame ? settings.load() : null
  })
  ipcMain.on('roll:save', (event, data) => {
    event.returnValue = event.senderFrame === screen.webContents.mainFrame && settings.save(data)
  })
  screen.webContents.on('will-navigate', event => event.preventDefault())
  screen.webContents.setWindowOpenHandler(({ url }) => {
    if (external.has(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  screen.on('close', event => {
    if (!local.printing()) return
    event.preventDefault()
    void dialog.showMessageBox(screen, { type: 'info', message: 'Printing is still in progress.',
      detail: 'Wait for the result or use Abort printing in the review before quitting.' })
  })
  screen.on('closed', () => { window = undefined })
  screen.webContents.on('will-prevent-unload', event => {
    const choice = dialog.showMessageBoxSync(screen, {
      type: 'warning', buttons: ['Keep editing', 'Discard edits and quit'], defaultId: 0, cancelId: 0,
      message: 'Discard unsaved batch edits?',
      detail: 'Changes made in DYMOmite will be lost. Your Excel workbook is unchanged.',
    })
    // Electron interprets preventing this event as permission to unload.
    if (choice === 1) event.preventDefault()
  })
  app.setAboutPanelOptions({ applicationName: 'DYMOmite', applicationVersion: 'v' + app.getVersion(), version: '',
    copyright: '© 2026 Benjamin Pollak' })
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' },
    { role: 'help', submenu: [{ label: 'DYMOmite User Guide', click: () => { void shell.openExternal(repository) } }] },
  ]))
  await screen.loadURL(local.origin + '/')
  screen.show()
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { window?.restore(); window?.show(); window?.focus() })
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => service?.close())
  void app.whenReady().then(launch).catch(() => {
    dialog.showErrorBox('DYMOmite could not open', 'Quit and reopen DYMOmite. If this continues, reinstall the app from the official GitHub release.')
    app.quit()
  })
}
