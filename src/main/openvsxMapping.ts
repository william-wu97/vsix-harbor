import type { ExtensionLinks, ExtensionSummary, ExtensionVersionInfo } from '../shared/types'
import { normalizePlatformId, UNIVERSAL_PLATFORM } from '../shared/platforms'
import { isValidExtensionId } from '../shared/target'
import { safeHttpUrl } from '../shared/url'

export type RawOvsxFiles = Record<string, string | undefined>

export interface RawOvsxDependency {
  namespace?: string
  extension?: string
  name?: string
  url?: string
}

export interface RawOvsxExtension {
  namespace?: string
  name?: string
  version?: string
  targetPlatform?: string | null
  displayName?: string
  description?: string
  namespaceDisplayName?: string
  verified?: boolean
  downloadCount?: number
  averageRating?: number
  reviewCount?: number
  timestamp?: string
  deprecated?: boolean
  preRelease?: boolean
  engines?: Record<string, string>
  dependencies?: RawOvsxDependency[]
  bundledExtensions?: RawOvsxDependency[]
  categories?: string[]
  tags?: string[]
  license?: string
  repository?: string
  homepage?: string
  bugs?: string
  qna?: string
  files?: RawOvsxFiles
  downloads?: Record<string, string>
  downloadSizes?: Record<string, number>
  allVersions?: Record<string, string>
  allVersionsUrl?: string
  versionAlias?: string[]
}

export type RawOvsxSearchItem = Pick<
  RawOvsxExtension,
  | 'namespace'
  | 'name'
  | 'version'
  | 'displayName'
  | 'description'
  | 'verified'
  | 'downloadCount'
  | 'averageRating'
  | 'reviewCount'
  | 'timestamp'
  | 'deprecated'
  | 'files'
>

export function ovsxWebUrl(namespace: string, name: string): string {
  return `https://open-vsx.org/extension/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function num(value: unknown): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export function normalizeOvsxFiles(files: RawOvsxFiles | undefined): Record<string, string> {
  const normalized: Record<string, string> = {}
  if (!files || typeof files !== 'object') return normalized
  for (const [key, value] of Object.entries(files)) {
    const url = safeHttpUrl(typeof value === 'string' ? value : undefined)
    if (url) normalized[key] = url
  }
  return normalized
}

function filesBaseFrom(files: Record<string, string>): string | undefined {
  for (const key of ['readme', 'changelog', 'license', 'icon', 'download', 'manifest']) {
    const raw = files[key]
    if (!raw) continue
    try {
      const url = new URL(raw)
      url.search = ''
      url.hash = ''
      url.pathname = url.pathname.replace(/\/[^/]*$/, '')
      return url.toString().replace(/\/+$/, '')
    } catch {
      // try the next file
    }
  }
  return undefined
}

function collectExtensionRefs(list: unknown): string[] {
  if (!Array.isArray(list)) return []
  const ids: string[] = []
  for (const item of list) {
    if (typeof item === 'string') {
      const candidate = item.trim()
      if (isValidExtensionId(candidate)) ids.push(candidate)
      continue
    }
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const namespace = text(record.namespace)
    const name = text(record.extension) || text(record.name)
    if (!namespace || !name) continue
    const candidate = `${namespace}.${name}`
    if (isValidExtensionId(candidate)) ids.push(candidate)
  }
  return Array.from(new Set(ids))
}

function mapOvsxLinks(raw: RawOvsxExtension, files: Record<string, string>): ExtensionLinks {
  return {
    repository: safeHttpUrl(raw.repository),
    support: safeHttpUrl(raw.bugs),
    homepage: safeHttpUrl(raw.homepage),
    license: safeHttpUrl(files.license),
    qna: safeHttpUrl(raw.qna)
  }
}

export function mapOvsxSummary(raw: RawOvsxExtension | RawOvsxSearchItem): ExtensionSummary {
  const namespace = text(raw.namespace) || 'unknown'
  const name = text(raw.name) || 'extension'
  const displayNameExtra = text((raw as RawOvsxExtension).namespaceDisplayName)
  const extra = raw as RawOvsxExtension
  const categories = Array.from(
    new Set((Array.isArray(extra.categories) ? extra.categories : []).map((item) => text(item)).filter(Boolean))
  )
  const tags = Array.from(
    new Set(
      (Array.isArray(extra.tags) ? extra.tags : [])
        .map((item) => text(item))
        .filter((item) => item.length > 0 && !item.startsWith('__'))
    )
  )
  const timestamp = text(raw.timestamp)

  return {
    id: `${namespace}.${name}`,
    publisher: namespace,
    publisherDisplayName: displayNameExtra || namespace,
    publisherVerified: raw.verified === true,
    name,
    displayName: text(raw.displayName) || name,
    shortDescription: text(raw.description),
    iconUrl: safeHttpUrl(raw.files?.icon),
    installs: Math.round(num(raw.downloadCount)),
    rating: num(raw.averageRating),
    ratingCount: Math.round(num(raw.reviewCount)),
    lastUpdated: timestamp,
    publishedDate: timestamp,
    categories,
    tags,
    latestVersion: text(raw.version),
    marketplaceUrl: ovsxWebUrl(namespace, name)
  }
}

/**
 * Extracts all concrete version strings (excluding aliases such as "latest") from
 * Open VSX metadata, keeping the API's newest-first order with the active latest version first.
 */
export function extractOvsxVersionList(raw: RawOvsxExtension): string[] {
  const latest = text(raw.version)
  const aliases = new Set<string>(['latest', 'preRelease'])
  if (Array.isArray(raw.versionAlias)) {
    for (const alias of raw.versionAlias) {
      const value = text(alias)
      if (value) aliases.add(value)
    }
  }
  const seen = new Set<string>()
  const versions: string[] = []
  if (raw.allVersions && typeof raw.allVersions === 'object') {
    for (const key of Object.keys(raw.allVersions)) {
      const version = key.trim()
      if (!version || version === latest || aliases.has(version) || seen.has(version)) continue
      seen.add(version)
      versions.push(version)
    }
  }
  if (latest) {
    return [latest, ...versions]
  }
  return versions
}

/**
 * Maps an Open VSX metadata document (latest or version-specific) into one
 * ExtensionVersionInfo per downloadable target platform.
 */
export function mapOvsxVersionVariants(raw: RawOvsxExtension): ExtensionVersionInfo[] {
  const version = text(raw.version)
  if (!version) return []

  const entries: Array<{ platform: string; url: string }> = []
  const downloads = raw.downloads && typeof raw.downloads === 'object' ? raw.downloads : {}
  for (const [platform, rawUrl] of Object.entries(downloads)) {
    const url = safeHttpUrl(typeof rawUrl === 'string' ? rawUrl : undefined)
    if (url) entries.push({ platform: normalizePlatformId(platform), url })
  }
  if (entries.length === 0) {
    const direct = safeHttpUrl(raw.files?.download)
    if (direct) {
      entries.push({
        platform: normalizePlatformId(text(raw.targetPlatform) || UNIVERSAL_PLATFORM),
        url: direct
      })
    }
  }
  if (entries.length === 0) return []

  const files = normalizeOvsxFiles(raw.files)
  const assetBaseUrl = filesBaseFrom(files)
  const links = mapOvsxLinks(raw, files)
  const dependencies = collectExtensionRefs(raw.dependencies)
  const pack = collectExtensionRefs(raw.bundledExtensions)
  const engines = raw.engines && typeof raw.engines === 'object' ? raw.engines : {}
  const engine = text(engines.vscode) || undefined
  const lastUpdated = text(raw.timestamp)
  const properties: Record<string, string> = {}
  if (engine) properties['Microsoft.VisualStudio.Code.Engine'] = engine

  return entries.map(({ platform, url }) => ({
    version,
    targetPlatform: platform,
    lastUpdated,
    vsixUrl: url,
    assetBaseUrl,
    engine,
    dependencies: [...dependencies],
    pack: [...pack],
    links: { ...links },
    files: { ...files, download: url },
    properties: { ...properties }
  }))
}
