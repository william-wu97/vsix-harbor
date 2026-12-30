import fs from 'node:fs'
import path from 'node:path'
import {
  BrowserWindow,
  Menu,
  app,
  clipboard,
  dialog,
  ipcMain,
  nativeTheme,
  session,
  shell
} from 'electron'
import type {
  AppInfo,
  ChangelogRequest,
  EnqueueRequest,
  ExtensionRequest,
  SearchRequest,
  SettingsPatch,
  ThemeMode,
  VersionRequest
} from '../shared/types'
import { detectHostPlatform } from '../shared/platforms'
import { isSafeExternalUrl } from '../shared/url'
import { DownloadManager } from './downloader'
import { MarketplaceService } from './marketplace'
import { OpenVsxService } from './openvsx'
import { ExtensionRegistry } from './registry'
import { Store } from './store'

const APP_NAME = 'VSIX Harbor'
const isMac = process.platform === 'darwin'

if (process.env.VSIX_HARBOR_USER_DATA) {
  const customUserData = path.resolve(process.env.VSIX_HARBOR_USER_DATA)
  try {
    fs.mkdirSync(customUserData, { recursive: true })
    app.setPath('userData', customUserData)
  } catch (error) {
    console.error('[startup] Failed to apply custom userData path:', error)
  }
}
app.setName(APP_NAME)

let mainWindow: BrowserWindow | null = null
let store: Store
let registry: ExtensionRegistry
let manager: DownloadManager

function resolveIconPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'icon.png')
    : path.join(__dirname, '../../resources/icon.png')
}

function resolveWindowBackground(theme: ThemeMode): string {
  if (theme === 'light') return '#f3f6fb'
  if (theme === 'dark') return '#090c13'
  return nativeTheme.shouldUseDarkColors ? '#090c13' : '#f3f6fb'
}

async function configureProxyFromEnvironment(): Promise<void> {
  const proxyUrl =
    process.env.HTTPS_PROXY ||
    process.env.https_proxy ||
    process.env.HTTP_PROXY ||
    process.env.http_proxy ||
    process.env.ALL_PROXY ||
    process.env.all_proxy
  if (!proxyUrl) return
  try {
    const parsed = new URL(proxyUrl)
    const allowed = ['http:', 'https:', 'socks:', 'socks4:', 'socks5:', 'socks5h:']
    if (!allowed.includes(parsed.protocol) || !parsed.host) return
    const scheme = parsed.protocol === 'socks5h:' ? 'socks5' : parsed.protocol.replace(':', '')
    const proxyRules = `${scheme}://${parsed.host}`
    const noProxy = (process.env.NO_PROXY || process.env.no_proxy || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => (item.startsWith('.') ? `*${item}` : item))
      .join(';')
    await session.defaultSession.setProxy({
      proxyRules,
      ...(noProxy ? { proxyBypassRules: noProxy } : {})
    })
  } catch (error) {
    console.warn('[startup] Ignoring invalid proxy environment variable:', error)
  }
}

function setupApplicationMenu(): void {
  if (!isMac) {
    Menu.setApplicationMenu(null)
    return
  }
  const viewSubmenu: Electron.MenuItemConstructorOptions[] = [{ role: 'togglefullscreen' }]
  if (!app.isPackaged) {
    viewSubmenu.push({ type: 'separator' }, { role: 'reload' }, { role: 'toggleDevTools' })
  }
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: APP_NAME,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    { label: '视图', submenu: viewSubmenu },
    {
      label: '窗口',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow(): BrowserWindow {
  const settings = store.getSettings()
  const iconPath = resolveIconPath()
  const win = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 1040,
    minHeight: 700,
    show: false,
    title: APP_NAME,
    backgroundColor: resolveWindowBackground(settings.theme),
    ...(isMac
      ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 18, y: 16 } }
      : { frame: false, icon: iconPath }),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false
    }
  })

  mainWindow = win

  const emitMaximized = (): void => {
    if (!win.isDestroyed()) {
      win.webContents.send('window:maximized', win.isMaximized())
    }
  }
  win.on('maximize', emitMaximized)
  win.on('unmaximize', emitMaximized)
  win.on('enter-full-screen', emitMaximized)
  win.on('leave-full-screen', emitMaximized)

  win.once('ready-to-show', () => {
    win.show()
    if (process.env.VSIX_HARBOR_DEVTOOLS === '1') {
      win.webContents.openDevTools({ mode: 'detach' })
    }
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url).catch(() => undefined)
    }
    return { action: 'deny' }
  })

  win.webContents.on('will-navigate', (event, url) => {
    const current = win.webContents.getURL()
    if (url === current || url.startsWith(`${current}#`)) return
    event.preventDefault()
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url).catch(() => undefined)
    }
  })

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
  })

  const devServerUrl = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && devServerUrl) {
    void win.loadURL(devServerUrl)
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  return win
}

async function revealTaskFile(id: string, showInFolder: boolean): Promise<void> {
  const task = manager.get(id)
  if (!task) throw new Error('下载记录不存在')
  if (task.status !== 'completed') throw new Error('文件尚未下载完成')
  if (!fs.existsSync(task.destPath)) {
    throw new Error('文件不存在，可能已被移动或删除，可以重新下载')
  }
  if (showInFolder) {
    shell.showItemInFolder(task.destPath)
    return
  }
  const error = await shell.openPath(task.destPath)
  if (error) throw new Error(`无法打开文件：${error}`)
}

function registerIpc(): void {
  ipcMain.handle('app:info', (): AppInfo => {
    return {
      name: APP_NAME,
      version: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      platform: process.platform,
      arch: process.arch,
      hostPlatform: detectHostPlatform(process.platform, process.arch),
      isPackaged: app.isPackaged
    }
  })

  ipcMain.handle('clipboard:writeText', (_event, text: unknown) => {
    if (typeof text === 'string') clipboard.writeText(text.slice(0, 20000))
  })

  ipcMain.handle('marketplace:search', (_event, request: SearchRequest) => registry.search(request))

  ipcMain.handle('marketplace:getExtension', (_event, request: ExtensionRequest) => {
    if (!request || typeof request !== 'object' || typeof request.extensionId !== 'string' || !request.extensionId.trim()) {
      throw new Error('扩展标识格式不正确')
    }
    return registry.getExtension(request)
  })

  ipcMain.handle('marketplace:getVersion', (_event, request: VersionRequest) => {
    if (!request || typeof request !== 'object') throw new Error('扩展版本参数不正确')
    return registry.getVersionVariants(request)
  })

  ipcMain.handle('marketplace:getChangelog', (_event, request: ChangelogRequest) => {
    if (!request || typeof request !== 'object') throw new Error('参数错误')
    return registry.getChangelog(request)
  })

  ipcMain.handle('downloads:list', () => manager.list())

  ipcMain.handle('downloads:enqueue', (_event, request: EnqueueRequest) => manager.enqueue(request))

  ipcMain.handle('downloads:cancel', (_event, id: unknown) => {
    if (typeof id !== 'string') return Promise.resolve()
    return manager.cancel(id)
  })

  ipcMain.handle('downloads:retry', (_event, id: unknown) => {
    if (typeof id !== 'string') return { ok: false, error: '下载任务不存在' }
    return manager.retry(id)
  })

  ipcMain.handle('downloads:remove', (_event, id: unknown) => {
    if (typeof id !== 'string') return Promise.resolve()
    return manager.remove(id)
  })

  ipcMain.handle('downloads:clearHistory', () => manager.clearHistory())

  ipcMain.handle('downloads:openFile', (_event, id: unknown) => {
    if (typeof id !== 'string') throw new Error('下载记录不存在')
    return revealTaskFile(id, false)
  })

  ipcMain.handle('downloads:showInFolder', (_event, id: unknown) => {
    if (typeof id !== 'string') throw new Error('下载记录不存在')
    return revealTaskFile(id, true)
  })

  ipcMain.handle('settings:get', () => store.getSettings())

  ipcMain.handle('settings:update', (_event, patch: SettingsPatch) => {
    const previous = store.getSettings()
    const next = store.updateSettings(patch ?? {})
    if (next.downloadDir !== previous.downloadDir) {
      manager.relocateQueued(next.downloadDir)
    }
    nativeTheme.themeSource = next.theme
    manager.refreshQueue()
    return next
  })

  ipcMain.handle('settings:chooseDirectory', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const current = store.getSettings().downloadDir
    try {
      fs.mkdirSync(current, { recursive: true })
    } catch {
      // The picker still works without a concrete default directory.
    }
    const options: Electron.OpenDialogOptions = {
      title: '选择下载目录',
      defaultPath: current,
      buttonLabel: '选择此目录',
      properties: ['openDirectory', 'createDirectory']
    }
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  ipcMain.handle('settings:openDownloadFolder', async () => {
    const dir = store.getSettings().downloadDir
    try {
      fs.mkdirSync(dir, { recursive: true })
    } catch {
      throw new Error('无法创建下载目录，请在设置中更换保存位置')
    }
    const error = await shell.openPath(dir)
    if (error) throw new Error(`无法打开下载目录：${error}`)
  })

  ipcMain.handle('shell:openExternal', async (_event, url: unknown) => {
    if (typeof url !== 'string' || !isSafeExternalUrl(url)) {
      throw new Error('不允许打开该链接')
    }
    await shell.openExternal(url)
  })

  ipcMain.on('window:minimize', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize()
  })

  ipcMain.on('window:toggleMaximize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
  })

  ipcMain.on('window:close', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.close()
  })

  ipcMain.handle('window:isMaximized', (event) => {
    return BrowserWindow.fromWebContents(event.sender)?.isMaximized() ?? false
  })
}

async function initialize(): Promise<void> {
  await configureProxyFromEnvironment()
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false)
  })

  store = new Store()
  nativeTheme.themeSource = store.getSettings().theme
  registry = new ExtensionRegistry(new MarketplaceService(), new OpenVsxService())
  manager = new DownloadManager(store, registry, (tasks) => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send('downloads:updated', tasks)
    }
  })

  registerIpc()
  setupApplicationMenu()
  app.setAboutPanelOptions({
    applicationName: APP_NAME,
    applicationVersion: app.getVersion(),
    copyright: 'VS Code extension downloader for offline use'
  })

  if (isMac && !app.isPackaged && app.dock) {
    try {
      app.dock.setIcon(resolveIconPath())
    } catch {
      // optional in development
    }
  }

  createWindow()
}

const hasSingleInstanceLock = app.requestSingleInstanceLock()

if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })

  app.whenReady().then(initialize).catch((error) => {
    console.error('[startup] Failed to initialize:', error)
    dialog.showErrorBox('启动失败', 'VSIX Harbor 初始化失败，请重新启动应用。')
    app.quit()
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && store) {
      createWindow()
    }
  })

  app.on('window-all-closed', () => {
    if (!isMac) app.quit()
  })

  app.on('before-quit', () => {
    manager?.shutdown()
  })
}
