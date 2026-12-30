export interface PlatformMeta {
  id: string
  label: string
  shortLabel: string
  os: 'any' | 'win32' | 'darwin' | 'linux' | 'alpine' | 'web'
  arch: string
}

export const UNIVERSAL_PLATFORM = 'universal'

export const PLATFORMS: PlatformMeta[] = [
  { id: 'universal', label: '通用 (Universal)', shortLabel: '通用', os: 'any', arch: 'any' },
  { id: 'win32-x64', label: 'Windows x64', shortLabel: 'Win x64', os: 'win32', arch: 'x64' },
  { id: 'win32-arm64', label: 'Windows ARM64', shortLabel: 'Win ARM64', os: 'win32', arch: 'arm64' },
  { id: 'win32-ia32', label: 'Windows x86', shortLabel: 'Win x86', os: 'win32', arch: 'ia32' },
  { id: 'darwin-arm64', label: 'macOS Apple Silicon', shortLabel: 'macOS ARM64', os: 'darwin', arch: 'arm64' },
  { id: 'darwin-x64', label: 'macOS Intel', shortLabel: 'macOS x64', os: 'darwin', arch: 'x64' },
  { id: 'linux-x64', label: 'Linux x64', shortLabel: 'Linux x64', os: 'linux', arch: 'x64' },
  { id: 'linux-arm64', label: 'Linux ARM64', shortLabel: 'Linux ARM64', os: 'linux', arch: 'arm64' },
  { id: 'linux-armhf', label: 'Linux ARM HF', shortLabel: 'Linux ARM HF', os: 'linux', arch: 'armhf' },
  { id: 'alpine-x64', label: 'Alpine x64', shortLabel: 'Alpine x64', os: 'alpine', arch: 'x64' },
  { id: 'alpine-arm64', label: 'Alpine ARM64', shortLabel: 'Alpine ARM64', os: 'alpine', arch: 'arm64' },
  { id: 'web', label: 'Web (浏览器)', shortLabel: 'Web', os: 'web', arch: 'web' }
]

const PLATFORM_MAP = new Map(PLATFORMS.map((item) => [item.id, item]))
const PLATFORM_ORDER = new Map(PLATFORMS.map((item, index) => [item.id, index]))

export function normalizePlatformId(platform: string | null | undefined): string {
  const value = (platform ?? '').trim()
  return value ? value : UNIVERSAL_PLATFORM
}

export function isKnownPlatform(id: string): boolean {
  return id === UNIVERSAL_PLATFORM || PLATFORM_MAP.has(id)
}

export function platformLabel(id: string | null | undefined): string {
  const normalized = normalizePlatformId(id)
  return PLATFORM_MAP.get(normalized)?.label ?? normalized
}

export function platformSortIndex(id: string): number {
  return PLATFORM_ORDER.get(normalizePlatformId(id)) ?? Number.MAX_SAFE_INTEGER
}

export function detectHostPlatform(platform: string, arch: string): string {
  if (platform === 'linux' && arch === 'arm') return 'linux-armhf'
  const candidate = `${platform}-${arch}`
  return PLATFORM_MAP.has(candidate) ? candidate : UNIVERSAL_PLATFORM
}

export function osDisplayName(platform: string): string {
  switch (platform) {
    case 'darwin':
      return 'macOS'
    case 'win32':
      return 'Windows'
    case 'linux':
      return 'Linux'
    default:
      return platform
  }
}
