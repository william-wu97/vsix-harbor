import type { MarketplaceSource } from './types'
import { normalizeSource } from './sources'

const EXTENSION_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,99}\.[a-z0-9][a-z0-9._-]{0,199}$/

const LOOSE_EXTENSION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]{0,99}\.[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/

/**
 * Parses user input that is meant to point directly at an extension.
 * Accepts canonical ids (publisher.name), Marketplace item URLs, Open VSX extension URLs
 * and vscode:extension URIs. Bare ids stay regular searches for the official Marketplace
 * unless they are lowercase canonical ids (so "Node.js" remains a search), while Open VSX
 * keeps the original casing because some namespaces/names are mixed-case (e.g. golang.Go).
 */
export function parseMarketplaceTarget(
  input: string,
  source: MarketplaceSource = 'marketplace'
): string | null {
  const raw = input.trim()
  if (!raw) return null

  const preserveCase = normalizeSource(source) === 'openvsx'

  if (/^vscode:extension\//i.test(raw)) {
    const value = raw.slice('vscode:extension/'.length).trim()
    if (preserveCase) return LOOSE_EXTENSION_ID_PATTERN.test(value) ? value : null
    const lower = value.toLowerCase()
    return EXTENSION_ID_PATTERN.test(lower) ? lower : null
  }

  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw)
      const host = url.hostname.toLowerCase()
      if (host === 'marketplace.visualstudio.com') {
        const item = url.searchParams.get('itemName')
        if (!item) return null
        const first = (item.split(',')[0] ?? '').trim().toLowerCase()
        return EXTENSION_ID_PATTERN.test(first) ? first : null
      }
      if (host === 'open-vsx.org' || host === 'www.open-vsx.org') {
        const match = /^\/extension\/([^/]+)\/([^/]+)/.exec(url.pathname)
        if (!match) return null
        try {
          const namespace = decodeURIComponent(match[1])
          const name = decodeURIComponent(match[2])
          const candidate = `${namespace}.${name}`
          return LOOSE_EXTENSION_ID_PATTERN.test(candidate) ? candidate : null
        } catch {
          return null
        }
      }
      return null
    } catch {
      return null
    }
  }

  if (preserveCase) {
    return LOOSE_EXTENSION_ID_PATTERN.test(raw) ? raw : null
  }
  return EXTENSION_ID_PATTERN.test(raw) ? raw : null
}

export function isValidExtensionId(input: string): boolean {
  return LOOSE_EXTENSION_ID_PATTERN.test(input.trim())
}

export function normalizeExtensionId(input: string): string {
  return input.trim().toLowerCase()
}

export function splitExtensionId(input: string): { namespace: string; name: string } | null {
  const trimmed = input.trim()
  if (!LOOSE_EXTENSION_ID_PATTERN.test(trimmed)) return null
  const dot = trimmed.indexOf('.')
  return { namespace: trimmed.slice(0, dot), name: trimmed.slice(dot + 1) }
}
