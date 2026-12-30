import { net } from 'electron'
import type {
  ChangelogRequest,
  ExtensionDetail,
  ExtensionLinks,
  ExtensionSummary,
  ExtensionVersionInfo,
  SearchRequest,
  SearchResponse,
  SortKey
} from '../shared/types'
import { normalizePlatformId } from '../shared/platforms'
import { isValidExtensionId, normalizeExtensionId } from '../shared/target'
import { safeHttpUrl } from '../shared/url'
import { renderAsset } from './content'

const GALLERY_QUERY_URL = 'https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery'
const GALLERY_API_VERSION = '7.2-preview.1'
// Marketplace rejects requests sent with Electron's default user agent ("User agent is blocked").
const USER_AGENT = 'VSIX-Harbor/1.0.0 (Desktop; Electron)'

// VSCode's own gallery query flags, composed from:
// IncludeVersions | IncludeFiles | IncludeCategoryAndTags | IncludeAssetUri | IncludeStatistics | IncludeLatestVersionOnly
const SEARCH_FLAGS = 902
// IncludeVersions | IncludeFiles | IncludeCategoryAndTags | IncludeAssetUri | IncludeVersionProperties | IncludeStatistics
const DETAIL_FLAGS = 407

const DEFAULT_PAGE_SIZE = 24
const MAX_PAGE_SIZE = 48
const MAX_PAGE = 200
const DETAIL_CACHE_TTL = 5 * 60 * 1000
const README_ERROR_CACHE_TTL = 45 * 1000
const ASSET_CACHE_TTL = 5 * 60 * 1000
const MAX_CACHE_ENTRIES = 40

const ASSET_MANIFEST = 'Microsoft.VisualStudio.Code.Manifest'
const ASSET_DETAILS = 'Microsoft.VisualStudio.Services.Content.Details'
const ASSET_CHANGELOG = 'Microsoft.VisualStudio.Services.Content.Changelog'
const ASSET_ICON = 'Microsoft.VisualStudio.Services.Icons.Default'
const ASSET_ICON_SMALL = 'Microsoft.VisualStudio.Services.Icons.Small'
const ASSET_VSIX = 'Microsoft.VisualStudio.Services.VSIXPackage'

const SORT_MAP: Record<SortKey, number> = {
  relevance: 0,
  installs: 4,
  updated: 1
}

const MARKETPLACE_BASE_URL = 'https://marketplace.visualstudio.com/items?itemName='

interface RawFile {
  assetType?: string
  source?: string
}

interface RawProperty {
  key?: string
  value?: string
}

interface RawVersion {
  version?: string
  targetPlatform?: string | null
  lastUpdated?: string
  assetUri?: string
  fallbackAssetUri?: string
  files?: RawFile[]
  properties?: RawProperty[]
  flags?: string
}

interface RawPublisher {
  publisherName?: string
  displayName?: string
  flags?: string
  domain?: string
  isDomainVerified?: boolean
}

interface RawStatistic {
  statisticName?: string
  value?: number
}

interface RawExtension {
  extensionName?: string
  displayName?: string
  publisher?: RawPublisher
  shortDescription?: string
  versions?: RawVersion[]
  versionsTruncated?: boolean
  statistics?: RawStatistic[]
  categories?: string[]
  tags?: string[]
  lastUpdated?: string
  publishedDate?: string
  flags?: string
}

interface RawQueryResult {
  extensions?: RawExtension[]
  resultMetadata?: Array<{
    metadataType?: string
    metadataItems?: Array<{ name?: string; count?: number }>
  }>
}

interface RawQueryResponse {
  results?: RawQueryResult[]
}

interface AssetTextResult {
  ok: boolean
  status: number
  text: string
  contentType: string
}

interface CacheEntry<T> {
  value: T
  expiresAt: number
}

export class MarketplaceError extends Error {
  readonly code: string

  constructor(message: string, code = 'MARKETPLACE_ERROR') {
    super(message)
    this.name = 'MarketplaceError'
    this.code = code
  }
}

export class ExtensionNotFoundError extends MarketplaceError {
  constructor(id: string) {
    super(`未找到扩展 “${id}”`, 'NOT_FOUND')
    this.name = 'ExtensionNotFoundError'
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function splitList(value: string | undefined): string[] {
  if (!value) return []
  const items = value
    .split(/[,\s]+/)
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length > 0 && isValidExtensionId(item))
  return Array.from(new Set(items))
}

function parseStatistics(raw: RawExtension): {
  installs: number
  rating: number
  ratingCount: number
  trendingWeekly?: number
} {
  const stats = new Map<string, number>()
  for (const item of raw.statistics ?? []) {
    if (item.statisticName && typeof item.value === 'number') {
      stats.set(item.statisticName, item.value)
    }
  }
  const trending = stats.get('trendingweekly')
  return {
    installs: Math.round(stats.get('install') ?? 0),
    rating: stats.get('averagerating') ?? 0,
    ratingCount: Math.round(stats.get('ratingcount') ?? 0),
    trendingWeekly: trending === undefined ? undefined : trending
  }
}

function pickIconUrl(versions: RawVersion[]): string | undefined {
  for (const preferred of [ASSET_ICON, ASSET_ICON_SMALL]) {
    for (const version of versions) {
      const file = version.files?.find((item) => item.assetType === preferred)
      const url = safeHttpUrl(file?.source)
      if (url) return url
    }
  }
  return undefined
}

function mapSummary(raw: RawExtension): ExtensionSummary {
  const publisher = raw.publisher ?? {}
  const publisherName = (publisher.publisherName ?? 'unknown').toLowerCase()
  const extensionName = (raw.extensionName ?? 'extension').toLowerCase()
  const id = `${publisherName}.${extensionName}`
  const versions = raw.versions ?? []
  const publisherFlags = (publisher.flags ?? '')
    .split(',')
    .map((flag) => flag.trim().toLowerCase())
    .filter(Boolean)
  const stats = parseStatistics(raw)
  const categories = Array.from(new Set((raw.categories ?? []).map((item) => item.trim()).filter(Boolean)))
  const tags = Array.from(
    new Set(
      (raw.tags ?? [])
        .map((item) => item.trim())
        .filter((item) => item.length > 0 && !item.startsWith('__'))
    )
  )

  return {
    id,
    publisher: publisherName,
    publisherDisplayName: publisher.displayName?.trim() || publisherName,
    publisherVerified: publisherFlags.includes('verified') || publisher.isDomainVerified === true,
    publisherDomain: safeHttpUrl(publisher.domain),
    name: extensionName,
    displayName: raw.displayName?.trim() || extensionName,
    shortDescription: raw.shortDescription?.trim() || '',
    iconUrl: pickIconUrl(versions),
    installs: stats.installs,
    rating: stats.rating,
    ratingCount: stats.ratingCount,
    trendingWeekly: stats.trendingWeekly,
    lastUpdated: raw.lastUpdated || versions[0]?.lastUpdated || '',
    publishedDate: raw.publishedDate || '',
    categories,
    tags,
    latestVersion: versions[0]?.version ?? '',
    marketplaceUrl: `${MARKETPLACE_BASE_URL}${encodeURIComponent(id)}`
  }
}

function readLink(properties: Record<string, string>, key: string): string | undefined {
  return safeHttpUrl(properties[key])
}

function mapLinks(properties: Record<string, string>): ExtensionLinks {
  const getStarted = readLink(properties, 'Microsoft.VisualStudio.Services.Links.Getstarted')
  const source = readLink(properties, 'Microsoft.VisualStudio.Services.Links.Source')
  const github = readLink(properties, 'Microsoft.VisualStudio.Services.Links.GitHub')
  const support =
    readLink(properties, 'Microsoft.VisualStudio.Services.Links.Support') ??
    readLink(properties, 'Microsoft.VisualStudio.Services.Links.Issues')
  const learn = readLink(properties, 'Microsoft.VisualStudio.Services.Links.Learn')
  const license = readLink(properties, 'Microsoft.VisualStudio.Services.Links.License')
  const qna =
    readLink(properties, 'Microsoft.VisualStudio.Services.CustomerQnALink') ??
    readLink(properties, 'Microsoft.VisualStudio.Services.Links.QnA')

  let repository = github ?? source
  if (!repository && getStarted) {
    try {
      const host = new URL(getStarted).hostname.toLowerCase()
      if (host.endsWith('github.com') || host.endsWith('gitlab.com') || host.endsWith('bitbucket.org')) {
        repository = getStarted
      }
    } catch {
      // ignore malformed url
    }
  }

  return {
    repository,
    support,
    homepage: getStarted ?? learn,
    license,
    qna
  }
}

function mapVersion(raw: RawVersion): ExtensionVersionInfo {
  const files: Record<string, string> = {}
  for (const file of raw.files ?? []) {
    if (file.assetType && file.source) files[file.assetType] = file.source
  }
  const properties: Record<string, string> = {}
  for (const property of raw.properties ?? []) {
    if (property.key) properties[property.key] = property.value ?? ''
  }
  const assetBaseUrl = safeHttpUrl(raw.assetUri) ?? safeHttpUrl(raw.fallbackAssetUri)
  if (assetBaseUrl) {
    for (const assetType of [ASSET_VSIX, ASSET_DETAILS, ASSET_CHANGELOG, ASSET_ICON, ASSET_ICON_SMALL, ASSET_MANIFEST]) {
      if (!files[assetType]) files[assetType] = `${assetBaseUrl}/${assetType}`
    }
  }

  return {
    version: raw.version ?? '',
    targetPlatform: normalizePlatformId(raw.targetPlatform),
    lastUpdated: raw.lastUpdated ?? '',
    vsixUrl: safeHttpUrl(files[ASSET_VSIX]),
    assetBaseUrl,
    engine: properties['Microsoft.VisualStudio.Code.Engine']?.trim() || undefined,
    dependencies: splitList(properties['Microsoft.VisualStudio.Code.ExtensionDependencies']),
    pack: splitList(properties['Microsoft.VisualStudio.Code.ExtensionPack']),
    links: mapLinks(properties),
    files,
    properties
  }
}

export class MarketplaceService {
  private readonly detailCache = new Map<string, CacheEntry<ExtensionDetail>>()
  private readonly changelogCache = new Map<string, CacheEntry<string | null>>()

  async search(request: SearchRequest): Promise<SearchResponse> {
    const query = typeof request?.query === 'string' ? request.query.trim().slice(0, 120) : ''
    const sort: SortKey =
      request?.sort === 'installs' || request?.sort === 'updated' || request?.sort === 'relevance'
        ? request.sort
        : 'relevance'
    const page = clamp(Math.floor(Number(request?.page) || 1), 1, MAX_PAGE)
    const pageSize = clamp(Math.floor(Number(request?.pageSize) || DEFAULT_PAGE_SIZE), 1, MAX_PAGE_SIZE)
    const effectiveSort: SortKey = !query && sort === 'relevance' ? 'installs' : sort

    const criteria: Array<{ filterType: number; value: string }> = [
      { filterType: 8, value: 'Microsoft.VisualStudio.Code' }
    ]
    if (query) criteria.push({ filterType: 10, value: query })

    const payload = {
      filters: [
        {
          criteria,
          pageNumber: page,
          pageSize,
          sortBy: SORT_MAP[effectiveSort],
          sortOrder: 0
        }
      ],
      assetTypes: [],
      flags: SEARCH_FLAGS
    }

    const raw = await this.queryGallery(payload, 20000)
    const result = raw.results?.[0]
    const extensions = result?.extensions ?? []
    const items = extensions.map(mapSummary).filter((item) => item.latestVersion || item.displayName)
    const totalItem = result?.resultMetadata
      ?.find((meta) => meta.metadataType === 'ResultCount')
      ?.metadataItems?.find((entry) => entry.name === 'TotalCount')
    const total = typeof totalItem?.count === 'number' ? totalItem.count : items.length
    const hasMore = page * pageSize < total && page < MAX_PAGE && items.length > 0

    return { items, total, page, pageSize, hasMore }
  }

  async getExtension(id: string, options?: { refresh?: boolean }): Promise<ExtensionDetail> {
    const input = typeof id === 'string' ? id.trim() : ''
    if (!isValidExtensionId(input)) {
      throw new MarketplaceError('扩展标识格式不正确，应为 publisher.extension', 'BAD_ID')
    }
    const cacheKey = normalizeExtensionId(input)
    if (!options?.refresh) {
      const cached = this.getCache(this.detailCache, cacheKey)
      if (cached) return cached
    }

    const payload = {
      filters: [{ criteria: [{ filterType: 7, value: input }], pageNumber: 1, pageSize: 1 }],
      assetTypes: [],
      flags: DETAIL_FLAGS
    }
    const raw = await this.queryGallery(payload, 30000)
    const rawExtension = raw.results?.[0]?.extensions?.[0]
    if (!rawExtension) throw new ExtensionNotFoundError(input)

    const summary = mapSummary(rawExtension)
    const versions = (rawExtension.versions ?? []).map(mapVersion).filter((version) => Boolean(version.version))
    if (versions.length === 0) {
      throw new MarketplaceError('该扩展没有可用的版本信息', 'EMPTY_VERSIONS')
    }

    const primary =
      versions.find((version) => version.files[ASSET_DETAILS] || version.assetBaseUrl) ?? versions[0]
    let readmeHtml: string | undefined
    let readmeError: string | undefined
    const readmeUrl = safeHttpUrl(primary.files[ASSET_DETAILS]) ?? primary.assetBaseUrl
    if (readmeUrl) {
      try {
        const asset = await this.fetchAssetText(readmeUrl, 8000)
        if (asset.ok) {
          readmeHtml = renderAsset(asset.text, asset.contentType, {
            assetBaseUrl: primary.assetBaseUrl,
            links: primary.links
          })
        } else if (asset.status !== 404) {
          readmeError = `无法加载扩展说明（HTTP ${asset.status}）`
        }
      } catch (error) {
        readmeError = error instanceof Error ? error.message : '无法加载扩展说明'
      }
    }

    const detail: ExtensionDetail = {
      ...summary,
      source: 'marketplace',
      versions,
      versionsTruncated: Boolean(rawExtension.versionsTruncated),
      readmeHtml: readmeHtml || undefined,
      readmeError
    }
    // Keep details with failed READMEs in a short-lived cache so queueing a download does not
    // re-fetch content; the retry button passes refresh=true to bypass this entry.
    this.setCache(
      this.detailCache,
      cacheKey,
      detail,
      readmeError ? README_ERROR_CACHE_TTL : DETAIL_CACHE_TTL
    )
    return detail
  }

  async getVersionVariants(id: string, version: string): Promise<ExtensionVersionInfo[]> {
    const detail = await this.getExtension(id)
    const targetVersion = typeof version === 'string' ? version.trim() : ''
    if (!targetVersion) return []
    return detail.versions.filter((item) => item.version === targetVersion)
  }

  async getChangelog(request: ChangelogRequest): Promise<string | null> {
    const detail = await this.getExtension(request.extensionId)
    const targetPlatform = normalizePlatformId(request.targetPlatform)
    const version =
      detail.versions.find(
        (item) => item.version === request.version && item.targetPlatform === targetPlatform
      ) ??
      detail.versions.find((item) => item.version === request.version) ??
      detail.versions[0]
    if (!version) return null

    const cacheKey = `${detail.id}@${version.version}@${version.targetPlatform}`
    const cached = this.getCache(this.changelogCache, cacheKey)
    if (cached !== undefined) return cached

    const url = safeHttpUrl(version.files[ASSET_CHANGELOG])
    if (!url) return null
    const asset = await this.fetchAssetText(url, 10000)
    if (!asset.ok) {
      if (asset.status === 404) {
        this.setCache(this.changelogCache, cacheKey, null, ASSET_CACHE_TTL)
        return null
      }
      throw new MarketplaceError(`加载更新日志失败（HTTP ${asset.status}）`, 'CHANGELOG_HTTP')
    }
    const html = renderAsset(asset.text, asset.contentType, {
      assetBaseUrl: version.assetBaseUrl,
      links: version.links
    })
    const result = html || null
    this.setCache(this.changelogCache, cacheKey, result, ASSET_CACHE_TTL)
    return result
  }

  private async queryGallery(payload: unknown, timeoutMs: number): Promise<RawQueryResponse> {
    const controller = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)

    try {
      let response: Response
      try {
        response = await net.fetch(GALLERY_QUERY_URL, {
          method: 'POST',
          headers: {
            Accept: `application/json;api-version=${GALLERY_API_VERSION}`,
            'Content-Type': 'application/json',
            'User-Agent': USER_AGENT
          },
          body: JSON.stringify(payload),
          signal: controller.signal
        })
      } catch {
        if (timedOut) {
          throw new MarketplaceError('请求超时，请检查网络连接后重试', 'TIMEOUT')
        }
        throw new MarketplaceError(
          '无法连接到 Visual Studio Marketplace，请检查网络连接或代理设置',
          'NETWORK'
        )
      }

      if (!response.ok) {
        if (response.status === 429) {
          throw new MarketplaceError('请求过于频繁，请稍后再试（HTTP 429）', 'RATE_LIMITED')
        }
        if (response.status >= 500) {
          throw new MarketplaceError(
            `Marketplace 服务暂时不可用（HTTP ${response.status}）`,
            'SERVER_ERROR'
          )
        }
        throw new MarketplaceError(`Marketplace 请求失败（HTTP ${response.status}）`, 'HTTP_ERROR')
      }

      try {
        return (await response.json()) as RawQueryResponse
      } catch {
        if (timedOut) {
          throw new MarketplaceError('请求超时，请检查网络连接后重试', 'TIMEOUT')
        }
        throw new MarketplaceError('Marketplace 返回了无法解析的数据', 'BAD_RESPONSE')
      }
    } finally {
      clearTimeout(timer)
    }
  }

  private async fetchAssetText(
    url: string,
    timeoutMs: number,
    attempts = 2
  ): Promise<AssetTextResult> {
    let lastError: unknown
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        return await this.fetchAssetTextOnce(url, timeoutMs)
      } catch (error) {
        lastError = error
        if (attempt < attempts) {
          await new Promise((resolve) => setTimeout(resolve, 300))
        }
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new MarketplaceError('加载扩展内容失败，请检查网络连接', 'NETWORK')
  }

  private async fetchAssetTextOnce(url: string, timeoutMs: number): Promise<AssetTextResult> {
    const controller = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)

    try {
      let response: Response
      try {
        response = await net.fetch(url, {
          method: 'GET',
          headers: {
            Accept: 'text/markdown, text/html, text/plain, */*',
            'User-Agent': USER_AGENT
          },
          signal: controller.signal
        })
      } catch {
        if (timedOut) {
          throw new MarketplaceError('加载扩展内容超时，请检查网络连接', 'TIMEOUT')
        }
        throw new MarketplaceError('加载扩展内容失败，请检查网络连接', 'NETWORK')
      }

      if (!response.ok) {
        return { ok: false, status: response.status, text: '', contentType: '' }
      }

      const contentLength = Number(response.headers.get('content-length') ?? 0)
      if (Number.isFinite(contentLength) && contentLength > 6_000_000) {
        throw new MarketplaceError('扩展说明内容过大，已跳过加载', 'CONTENT_TOO_LARGE')
      }

      let text: string
      try {
        text = await response.text()
      } catch {
        if (timedOut) {
          throw new MarketplaceError('加载扩展内容超时，请检查网络连接', 'TIMEOUT')
        }
        throw new MarketplaceError('读取扩展内容失败', 'READ_ERROR')
      }

      return {
        ok: true,
        status: response.status,
        text: text.length > 1_500_000 ? text.slice(0, 1_500_000) : text,
        contentType: response.headers.get('content-type') ?? ''
      }
    } finally {
      clearTimeout(timer)
    }
  }

  private getCache<T>(cache: Map<string, CacheEntry<T>>, key: string): T | undefined {
    const entry = cache.get(key)
    if (!entry) return undefined
    if (entry.expiresAt <= Date.now()) {
      cache.delete(key)
      return undefined
    }
    return entry.value
  }

  private setCache<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number): void {
    cache.delete(key)
    cache.set(key, { value, expiresAt: Date.now() + ttlMs })
    while (cache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = cache.keys().next().value
      if (oldestKey === undefined) break
      cache.delete(oldestKey)
    }
  }
}
