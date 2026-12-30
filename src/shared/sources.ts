import type { MarketplaceSource } from './types'

export const DEFAULT_SOURCE: MarketplaceSource = 'marketplace'

export const MARKETPLACE_SOURCES: MarketplaceSource[] = ['marketplace', 'openvsx']

export function isMarketplaceSource(value: unknown): value is MarketplaceSource {
  return value === 'marketplace' || value === 'openvsx'
}

export function normalizeSource(value: unknown): MarketplaceSource {
  return value === 'openvsx' ? 'openvsx' : 'marketplace'
}

export function sourceLabel(source: MarketplaceSource): string {
  return normalizeSource(source) === 'openvsx' ? 'Open VSX' : 'VS Code Marketplace'
}

export function sourceShortLabel(source: MarketplaceSource): string {
  return normalizeSource(source) === 'openvsx' ? 'Open VSX' : 'Marketplace'
}

export function sourceHomeUrl(source: MarketplaceSource): string {
  return normalizeSource(source) === 'openvsx'
    ? 'https://open-vsx.org/'
    : 'https://marketplace.visualstudio.com/vscode'
}
