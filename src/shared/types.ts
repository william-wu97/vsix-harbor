export type PlatformId = string

export type MarketplaceSource = 'marketplace' | 'openvsx'

export type SortKey = 'relevance' | 'installs' | 'updated'

export type ThemeMode = 'system' | 'dark' | 'light'

export type DownloadStatus = 'queued' | 'downloading' | 'completed' | 'error' | 'cancelled'

export interface ExtensionSummary {
  id: string
  publisher: string
  publisherDisplayName: string
  publisherVerified: boolean
  publisherDomain?: string
  name: string
  displayName: string
  shortDescription: string
  iconUrl?: string
  installs: number
  rating: number
  ratingCount: number
  trendingWeekly?: number
  lastUpdated: string
  publishedDate: string
  categories: string[]
  tags: string[]
  latestVersion: string
  marketplaceUrl: string
}

export interface ExtensionLinks {
  repository?: string
  support?: string
  homepage?: string
  license?: string
  qna?: string
}

export interface ExtensionVersionInfo {
  version: string
  targetPlatform: PlatformId
  lastUpdated: string
  vsixUrl?: string
  assetBaseUrl?: string
  engine?: string
  dependencies: string[]
  pack: string[]
  links: ExtensionLinks
  files: Record<string, string>
  properties: Record<string, string>
}

export interface ExtensionDetail extends ExtensionSummary {
  source: MarketplaceSource
  versions: ExtensionVersionInfo[]
  /** All version strings, newest first. Present when platforms are loaded lazily (Open VSX). */
  versionList?: string[]
  versionsTruncated: boolean
  readmeHtml?: string
  readmeError?: string
}

export interface SearchRequest {
  source: MarketplaceSource
  query: string
  sort: SortKey
  page: number
  pageSize?: number
}

export interface ExtensionRequest {
  extensionId: string
  source: MarketplaceSource
  /** Bypass the detail cache and fetch fresh metadata (used by the retry button). */
  refresh?: boolean
}

export interface VersionRequest extends ExtensionRequest {
  version: string
}

export interface SearchResponse {
  items: ExtensionSummary[]
  total: number
  page: number
  pageSize: number
  hasMore: boolean
}

export interface DownloadTask {
  id: string
  source: MarketplaceSource
  extensionId: string
  displayName: string
  publisherDisplayName: string
  iconUrl?: string
  version: string
  targetPlatform: PlatformId
  fileName: string
  destPath: string
  status: DownloadStatus
  received: number
  total: number
  speed: number
  error?: string
  createdAt: number
  startedAt?: number
  finishedAt?: number
}

export interface EnqueueRequest {
  source: MarketplaceSource
  extensionId: string
  version: string
  targetPlatform: PlatformId
}

export interface EnqueueResult {
  ok: boolean
  task?: DownloadTask
  error?: string
}

export interface AppSettings {
  source: MarketplaceSource
  downloadDir: string
  concurrency: number
  defaultPlatform: 'auto' | PlatformId
  theme: ThemeMode
}

export type SettingsPatch = Partial<AppSettings>

export interface AppInfo {
  name: string
  version: string
  electron: string
  chrome: string
  node: string
  platform: string
  arch: string
  hostPlatform: PlatformId
  isPackaged: boolean
}

export interface ChangelogRequest {
  source: MarketplaceSource
  extensionId: string
  version: string
  targetPlatform: PlatformId
}

export interface VsixHarborApi {
  platform: string
  arch: string
  hostPlatform: PlatformId
  app: {
    info: () => Promise<AppInfo>
  }
  clipboard: {
    writeText: (text: string) => Promise<void>
  }
  marketplace: {
    search: (req: SearchRequest) => Promise<SearchResponse>
    getExtension: (req: ExtensionRequest) => Promise<ExtensionDetail>
    getVersion: (req: VersionRequest) => Promise<ExtensionVersionInfo[]>
    getChangelog: (req: ChangelogRequest) => Promise<string | null>
  }
  downloads: {
    list: () => Promise<DownloadTask[]>
    enqueue: (req: EnqueueRequest) => Promise<EnqueueResult>
    cancel: (id: string) => Promise<void>
    retry: (id: string) => Promise<EnqueueResult>
    remove: (id: string) => Promise<void>
    clearHistory: () => Promise<void>
    openFile: (id: string) => Promise<void>
    showInFolder: (id: string) => Promise<void>
    onUpdated: (callback: (tasks: DownloadTask[]) => void) => () => void
  }
  settings: {
    get: () => Promise<AppSettings>
    update: (patch: SettingsPatch) => Promise<AppSettings>
    chooseDirectory: () => Promise<string | null>
    openDownloadFolder: () => Promise<void>
  }
  shell: {
    openExternal: (url: string) => Promise<void>
  }
  window: {
    minimize: () => void
    toggleMaximize: () => void
    close: () => void
    isMaximized: () => Promise<boolean>
    onMaximizeChange: (callback: (maximized: boolean) => void) => () => void
  }
}
