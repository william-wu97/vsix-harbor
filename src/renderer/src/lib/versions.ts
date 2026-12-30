import type { ExtensionVersionInfo } from '@shared/types'
import { platformSortIndex, UNIVERSAL_PLATFORM } from '@shared/platforms'

export interface VersionGroup {
  version: string
  lastUpdated: string
  variants: ExtensionVersionInfo[]
}

export function groupVersions(versions: ExtensionVersionInfo[]): VersionGroup[] {
  const groups: VersionGroup[] = []
  const byVersion = new Map<string, VersionGroup>()
  for (const variant of versions) {
    let group = byVersion.get(variant.version)
    if (!group) {
      group = { version: variant.version, lastUpdated: variant.lastUpdated, variants: [] }
      byVersion.set(variant.version, group)
      groups.push(group)
    }
    group.variants.push(variant)
  }
  return groups
}

export function sortVariants(
  variants: ExtensionVersionInfo[],
  hostPlatform: string,
  preference: 'auto' | string
): ExtensionVersionInfo[] {
  const preferred = preference === 'auto' ? hostPlatform : preference
  const rank = (variant: ExtensionVersionInfo): number => {
    if (variant.targetPlatform === preferred) return 0
    if (variant.targetPlatform === hostPlatform) return 1
    if (variant.targetPlatform === UNIVERSAL_PLATFORM) return 2
    return 10 + platformSortIndex(variant.targetPlatform)
  }
  return [...variants].sort((a, b) => rank(a) - rank(b))
}

export function choosePlatform(
  variants: ExtensionVersionInfo[],
  hostPlatform: string,
  preference: 'auto' | string
): string {
  if (variants.length === 0) return UNIVERSAL_PLATFORM
  const preferred = preference === 'auto' ? hostPlatform : preference
  const candidates = [
    preferred,
    hostPlatform,
    UNIVERSAL_PLATFORM
  ]
  for (const candidate of candidates) {
    if (variants.some((variant) => variant.targetPlatform === candidate)) return candidate
  }
  // No exact match: stay within the host OS family before falling back to any target.
  const hostOs = hostPlatform.split('-')[0]
  const sameOs = sortVariants(variants, hostPlatform, preference).find(
    (variant) => variant.targetPlatform.split('-')[0] === hostOs
  )
  if (sameOs) return sameOs.targetPlatform
  return sortVariants(variants, hostPlatform, preference)[0]?.targetPlatform ?? UNIVERSAL_PLATFORM
}

export function isPlatformCompatible(platform: string, hostPlatform: string): boolean {
  return platform === UNIVERSAL_PLATFORM || platform === hostPlatform
}
