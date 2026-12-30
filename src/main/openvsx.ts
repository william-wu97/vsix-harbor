import { net } from 'electron'
import type {
  ChangelogRequest,
  ExtensionDetail,
  ExtensionLinks,
  ExtensionVersionInfo,
  SearchRequest,
  SearchResponse,
  SortKey
} from '../shared/types'
import { normalizePlatformId } from '../shared/platforms'
import { isValidExtensionId, normalizeExtensionId, splitExtensionId } from '../shared/target'
import { safeHttpUrl } from '../shared/url'
import { renderAsset } from './content'
import { ExtensionNotFoundError, MarketplaceError } from './marketplace'
import {
  extractOvsxVersionList,
  mapOvsxSummary,
  mapOvsxVersionVariants,
  normalizeOvsxFiles,
  type RawOvsxExtension,
  type RawOvsxSearchItem
} from './openvsxMapping'

const OPEN_VSX_API = 'https://open-vsx.org/api'
const USER_AGENT = 'VSIX-Harbor/1.0.0 (Desktop; Electron)'

const DEFAULT_PAGE_SIZE = 24
const MAX_PAGE_SIZE = 48
const MAX_PAGE = 200

const DETAIL_CACHE_TTL = 5 * 60 * 1000
const README_ERROR_CACHE_TTL = 45 * 1000
const VERSION_CACHE_TTL = 5 * 60 * 1000
const CHANGELOG_CACHE_TTL = 5 * 60 * 1000
const MAX_CACHE_ENTRIES = 40

const SORT_PARAM: Record<SortKey, string> = {
  relevance: 'relevance',
  installs: 'downloadCount',
  updated: 'timestamp'
}

interface RawOvsxSearchResponse {
  extensions?: RawOvsxSearchItem[]
  offset?: number
  totalSize?: number
  error?: string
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

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export class OpenVsxService {
  private readonly detailCache = new Map<string, CacheEntry<ExtensionDetail>>()
  private readonly versionCache = new Map<string, CacheEntry<ExtensionVersionInfo[]>>()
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

    const params = new URLSearchParams()
    params.set('size', String(pageSize))
    params.set('offset', String((page - 1) * pageSize))
    params.set('sortBy', SORT_PARAM[effectiveSort])
    params.set('sortOrder', 'desc')
    if (query) params.set('query', query)

    const raw = await this.fetchJson<RawOvsxSearchResponse>(
      `${OPEN_VSX_API}/-/search?${params.toString()}`,
      20000
    )
    const extensions = Array.isArray(raw.extensions) ? raw.extensions : []
    const items = extensions
      .filter(
        (item): item is RawOvsxSearchItem =>
          Boolean(item) && typeof item.namespace === 'string' && typeof item.name === 'string'
      )
      .map((item) => mapOvsxSummary(item))

    const total = Number.isFinite(raw.totalSize) ? Number(raw.totalSize) : items.length
    const offset = Number.isFinite(raw.offset) ? Number(raw.offset) : (page - 1) * pageSize
    const hasMore = offset + items.length < total && page < MAX_PAGE && items.length > 0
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

    const raw = await this.fetchJson<RawOvsxExtension>(this.endpoint(input, []), 30000, () => new ExtensionNotFoundError(input))
    if (!raw || typeof raw !== 'object' || !raw.namespace || !raw.name || !raw.version) {
      throw new ExtensionNotFoundError(input)
    }

    const summary = mapOvsxSummary(raw)
    const variants = mapOvsxVersionVariants(raw)
    const versionList = extractOvsxVersionList(raw)
    const normalizedFiles = normalizeOvsxFiles(raw.files)
    const fallbackLinks: ExtensionLinks = {
      repository: safeHttpUrl(raw.repository),
      support: safeHttpUrl(raw.bugs),
      homepage: safeHttpUrl(raw.homepage),
      license: safeHttpUrl(normalizedFiles.license),
      qna: safeHttpUrl(raw.qna)
    }
    const links = variants[0]?.links ?? fallbackLinks
    const assetBaseUrl = variants[0]?.assetBaseUrl

    let readmeHtml: string | undefined
    let readmeError: string | undefined
    const readmeUrl = safeHttpUrl(normalizedFiles.readme)
    if (readmeUrl) {
      try {
        const asset = await this.fetchAssetText(readmeUrl, 8000)
        if (asset.ok) {
          readmeHtml = renderAsset(asset.text, asset.contentType, { assetBaseUrl, links })
        } else if (asset.status !== 404) {
          readmeError = `无法加载扩展说明（HTTP ${asset.status}）`
        }
      } catch (error) {
        readmeError = error instanceof Error ? error.message : '无法加载扩展说明'
      }
    }

    const detail: ExtensionDetail = {
      ...summary,
      source: 'openvsx',
      versions: variants,
      versionList,
      versionsTruncated: false,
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

  /**
   * Open VSX only exposes platform download maps per version, so metadata for older
   * versions is fetched on demand when the user switches versions in the detail view.
   */
  async getVersionVariants(id: string, version: string): Promise<ExtensionVersionInfo[]> {
    const input = typeof id === 'string' ? id.trim() : ''
    const targetVersion = typeof version === 'string' ? version.trim() : ''
    if (!isValidExtensionId(input) || !targetVersion) {
      throw new MarketplaceError('扩展版本参数不正确', 'BAD_VERSION')
    }
    const cacheKey = `${normalizeExtensionId(input)}@${targetVersion}`
    const cached = this.getCache(this.versionCache, cacheKey)
    if (cached) return cached

    const raw = await this.fetchJson<RawOvsxExtension>(
      this.endpoint(input, [targetVersion]),
      25000,
      () => new MarketplaceError(`在 Open VSX 上未找到版本 “${targetVersion}”`, 'NOT_FOUND')
    )
    const variants = mapOvsxVersionVariants(raw)
    this.setCache(this.versionCache, cacheKey, variants, VERSION_CACHE_TTL)
    return variants
  }

  async getChangelog(request: ChangelogRequest): Promise<string | null> {
    const extensionId = typeof request?.extensionId === 'string' ? request.extensionId.trim() : ''
    const version = typeof request?.version === 'string' ? request.version.trim() : ''
    const targetPlatform = normalizePlatformId(request?.targetPlatform)
    if (!isValidExtensionId(extensionId) || !version) return null

    const cacheKey = `${normalizeExtensionId(extensionId)}@${version}@${targetPlatform}`
    const cached = this.getCache(this.changelogCache, cacheKey)
    if (cached !== undefined) return cached

    const variants = await this.getVersionVariants(extensionId, version)
    const variant =
      variants.find((item) => item.targetPlatform === targetPlatform) ?? variants[0]
    if (!variant) {
      this.setCache(this.changelogCache, cacheKey, null, CHANGELOG_CACHE_TTL)
      return null
    }
    const url = safeHttpUrl(variant.files.changelog)
    if (!url) {
      this.setCache(this.changelogCache, cacheKey, null, CHANGELOG_CACHE_TTL)
      return null
    }
    const asset = await this.fetchAssetText(url, 10000)
    if (!asset.ok) {
      if (asset.status === 404) {
        this.setCache(this.changelogCache, cacheKey, null, CHANGELOG_CACHE_TTL)
        return null
      }
      throw new MarketplaceError(`加载更新日志失败（HTTP ${asset.status}）`, 'CHANGELOG_HTTP')
    }
    const html = renderAsset(asset.text, asset.contentType, {
      assetBaseUrl: variant.assetBaseUrl,
      links: variant.links
    })
    const result = html || null
    this.setCache(this.changelogCache, cacheKey, result, CHANGELOG_CACHE_TTL)
    return result
  }

  private endpoint(id: string, extraSegments: string[]): string {
    const parts = splitExtensionId(id)
    if (!parts) {
      throw new MarketplaceError('扩展标识格式不正确，应为 publisher.extension', 'BAD_ID')
    }
    const segments = [
      OPEN_VSX_API,
      encodeURIComponent(parts.namespace),
      encodeURIComponent(parts.name),
      ...extraSegments.map((segment) => encodeURIComponent(segment))
    ]
    return segments.join('/')
  }

  private async fetchJson<T>(
    url: string,
    timeoutMs: number,
    notFoundFactory?: () => Error
  ): Promise<T> {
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
            Accept: 'application/json',
            'User-Agent': USER_AGENT
          },
          signal: controller.signal
        })
      } catch {
        if (timedOut) {
          throw new MarketplaceError('Open VSX 请求超时，请检查网络连接后重试', 'TIMEOUT')
        }
        throw new MarketplaceError(
          '无法连接到 Open VSX，请检查网络连接或代理设置',
          'NETWORK'
        )
      }

      if (!response.ok) {
        if (response.status === 404) {
          throw notFoundFactory
            ? notFoundFactory()
            : new MarketplaceError('Open VSX 上不存在请求的资源（HTTP 404）', 'NOT_FOUND')
        }
        if (response.status === 429) {
          throw new MarketplaceError('Open VSX 请求过于频繁，请稍后再试（HTTP 429）', 'RATE_LIMITED')
        }
        if (response.status >= 500) {
          throw new MarketplaceError(
            `Open VSX 服务暂时不可用（HTTP ${response.status}）`,
            'SERVER_ERROR'
          )
        }
        throw new MarketplaceError(`Open VSX 请求失败（HTTP ${response.status}）`, 'HTTP_ERROR')
      }

      try {
        return (await response.json()) as T
      } catch {
        if (timedOut) {
          throw new MarketplaceError('Open VSX 请求超时，请检查网络连接后重试', 'TIMEOUT')
        }
        throw new MarketplaceError('Open VSX 返回了无法解析的数据', 'BAD_RESPONSE')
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
