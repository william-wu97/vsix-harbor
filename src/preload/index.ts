import { contextBridge, ipcRenderer } from 'electron'
import type {
  AppInfo,
  AppSettings,
  ChangelogRequest,
  DownloadTask,
  EnqueueRequest,
  EnqueueResult,
  ExtensionDetail,
  ExtensionRequest,
  ExtensionVersionInfo,
  SearchRequest,
  SearchResponse,
  SettingsPatch,
  VersionRequest,
  VsixHarborApi
} from '../shared/types'
import { detectHostPlatform } from '../shared/platforms'

const hostPlatform = detectHostPlatform(process.platform, process.arch)

const api: VsixHarborApi = {
  platform: process.platform,
  arch: process.arch,
  hostPlatform,
  app: {
    info: () => ipcRenderer.invoke('app:info') as Promise<AppInfo>
  },
  clipboard: {
    writeText: (text: string) => ipcRenderer.invoke('clipboard:writeText', text) as Promise<void>
  },
  marketplace: {
    search: (request: SearchRequest) =>
      ipcRenderer.invoke('marketplace:search', request) as Promise<SearchResponse>,
    getExtension: (request: ExtensionRequest) =>
      ipcRenderer.invoke('marketplace:getExtension', request) as Promise<ExtensionDetail>,
    getVersion: (request: VersionRequest) =>
      ipcRenderer.invoke('marketplace:getVersion', request) as Promise<ExtensionVersionInfo[]>,
    getChangelog: (request: ChangelogRequest) =>
      ipcRenderer.invoke('marketplace:getChangelog', request) as Promise<string | null>
  },
  downloads: {
    list: () => ipcRenderer.invoke('downloads:list') as Promise<DownloadTask[]>,
    enqueue: (request: EnqueueRequest) =>
      ipcRenderer.invoke('downloads:enqueue', request) as Promise<EnqueueResult>,
    cancel: (id: string) => ipcRenderer.invoke('downloads:cancel', id) as Promise<void>,
    retry: (id: string) => ipcRenderer.invoke('downloads:retry', id) as Promise<EnqueueResult>,
    remove: (id: string) => ipcRenderer.invoke('downloads:remove', id) as Promise<void>,
    clearHistory: () => ipcRenderer.invoke('downloads:clearHistory') as Promise<void>,
    openFile: (id: string) => ipcRenderer.invoke('downloads:openFile', id) as Promise<void>,
    showInFolder: (id: string) => ipcRenderer.invoke('downloads:showInFolder', id) as Promise<void>,
    onUpdated: (callback: (tasks: DownloadTask[]) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, tasks: DownloadTask[]) => {
        if (Array.isArray(tasks)) callback(tasks)
      }
      ipcRenderer.on('downloads:updated', listener)
      return () => {
        ipcRenderer.removeListener('downloads:updated', listener)
      }
    }
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get') as Promise<AppSettings>,
    update: (patch: SettingsPatch) =>
      ipcRenderer.invoke('settings:update', patch) as Promise<AppSettings>,
    chooseDirectory: () =>
      ipcRenderer.invoke('settings:chooseDirectory') as Promise<string | null>,
    openDownloadFolder: () => ipcRenderer.invoke('settings:openDownloadFolder') as Promise<void>
  },
  shell: {
    openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url) as Promise<void>
  },
  window: {
    minimize: () => ipcRenderer.send('window:minimize'),
    toggleMaximize: () => ipcRenderer.send('window:toggleMaximize'),
    close: () => ipcRenderer.send('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized') as Promise<boolean>,
    onMaximizeChange: (callback: (maximized: boolean) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, maximized: boolean) => {
        callback(Boolean(maximized))
      }
      ipcRenderer.on('window:maximized', listener)
      return () => {
        ipcRenderer.removeListener('window:maximized', listener)
      }
    }
  }
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('vsixHarbor', api)
} else {
  // Fallback for unusual configurations where context isolation is disabled.
  ;(globalThis as unknown as { vsixHarbor: VsixHarborApi }).vsixHarbor = api
}
