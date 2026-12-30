import { marked } from 'marked'
import sanitizeHtml from 'sanitize-html'
import type { ExtensionLinks } from '../shared/types'

export interface RenderContext {
  assetBaseUrl?: string
  links: ExtensionLinks
}

interface RepoBases {
  raw?: string
  blob?: string
}

function looksLikeHtml(raw: string, contentType: string): boolean {
  const type = contentType.toLowerCase()
  if (type.includes('text/html') || type.includes('application/xhtml')) return true
  if (type.includes('text/markdown') || type.includes('text/plain')) return false
  return /^\s*(?:<!doctype\s+html|<html\b|<body\b)/i.test(raw)
}

function resolveRepoBases(links: ExtensionLinks): RepoBases {
  const candidates = [links.repository, links.homepage, links.support, links.qna]
  for (const candidate of candidates) {
    if (!candidate) continue
    const match = /^https?:\/\/github\.com\/([^/\s]+)\/([^/\s#?]+)/i.exec(candidate)
    if (!match) continue
    const owner = match[1]
    const repo = match[2].replace(/\.git$/i, '')
    if (!owner || !repo) continue
    return {
      raw: `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/`,
      blob: `https://github.com/${owner}/${repo}/blob/HEAD/`
    }
  }
  return {}
}

function resolveContentUrl(
  rawValue: string,
  kind: 'image' | 'link',
  bases: RepoBases,
  context: RenderContext
): string {
  const value = rawValue.trim()
  if (!value) return ''
  if (value.startsWith('#')) return kind === 'link' ? value : ''
  if (kind === 'image' && /^data:image\//i.test(value)) return value
  if (value.startsWith('//')) return `https:${value}`
  if (/^https?:\/\//i.test(value)) return value
  if (/^mailto:/i.test(value)) return kind === 'link' ? value : ''
  // Drop javascript:, vbscript:, data:text/html, vscode:, command: and other schemes.
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return ''
  if (value.startsWith('?')) return ''

  const repoBase = kind === 'image' ? bases.raw : bases.blob ?? bases.raw
  const cleaned = value.replace(/^\/+/, '')
  if (repoBase) {
    try {
      return new URL(cleaned, repoBase).toString()
    } catch {
      // fall through
    }
  }
  if (context.assetBaseUrl) {
    try {
      return new URL(cleaned, `${context.assetBaseUrl}/`).toString()
    } catch {
      // fall through
    }
  }
  if (kind === 'link') {
    try {
      return new URL(value.startsWith('/') ? value.slice(1) : value, 'https://marketplace.visualstudio.com/').toString()
    } catch {
      return ''
    }
  }
  return ''
}

const ALLOWED_TAGS = [
  'a',
  'abbr',
  'article',
  'aside',
  'b',
  'bdi',
  'bdo',
  'big',
  'blockquote',
  'br',
  'caption',
  'center',
  'cite',
  'code',
  'col',
  'colgroup',
  'dd',
  'del',
  'details',
  'dfn',
  'div',
  'dl',
  'dt',
  'em',
  'figcaption',
  'figure',
  'footer',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'i',
  'img',
  'input',
  'ins',
  'kbd',
  'li',
  'main',
  'mark',
  'ol',
  'p',
  'picture',
  'pre',
  'q',
  'rp',
  'rt',
  'ruby',
  's',
  'samp',
  'section',
  'small',
  'source',
  'span',
  'strike',
  'strong',
  'sub',
  'summary',
  'sup',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'tt',
  'u',
  'ul',
  'var',
  'wbr'
]

/**
 * Converts a Marketplace README/changelog asset (markdown or HTML) into safe HTML
 * that the renderer can display. Remote markup is untrusted, so it passes through
 * marked (for markdown) and sanitize-html with a strict tag/attribute/scheme allowlist.
 */
export function renderAsset(raw: string, contentType: string, context: RenderContext): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  const html = looksLikeHtml(trimmed, contentType)
    ? trimmed
    : String(marked.parse(trimmed, { gfm: true, breaks: false, async: false }))
  const bases = resolveRepoBases(context.links)

  const clean = sanitizeHtml(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      '*': ['id', 'class', 'title', 'align', 'dir', 'lang'],
      a: ['href', 'name', 'target', 'rel', 'id', 'title'],
      img: ['src', 'alt', 'title', 'width', 'height', 'align', 'loading', 'decoding'],
      source: ['src', 'srcset', 'type', 'media'],
      input: ['type', 'checked', 'disabled'],
      ol: ['start', 'type'],
      table: ['align', 'width'],
      td: ['colspan', 'rowspan', 'align', 'valign', 'width'],
      th: ['colspan', 'rowspan', 'align', 'valign', 'scope', 'width'],
      col: ['width', 'span'],
      colgroup: ['span'],
      details: ['open']
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: {
      img: ['http', 'https', 'data'],
      source: ['http', 'https', 'data']
    },
    allowedSchemesAppliedToAttributes: ['href', 'src', 'srcset', 'cite'],
    allowProtocolRelative: false,
    transformTags: {
      a: (_tagName, attribs) => {
        const next: Record<string, string> = {}
        if (attribs.id) next.id = attribs.id
        if (attribs.name) next.name = attribs.name
        if (attribs.title) next.title = attribs.title
        const rawHref = (attribs.href ?? '').trim()
        if (rawHref.startsWith('#')) {
          next.href = rawHref
        } else {
          const href = resolveContentUrl(rawHref, 'link', bases, context)
          if (href) {
            next.href = href
            next.target = '_blank'
            next.rel = 'noopener noreferrer'
          }
        }
        return { tagName: 'a', attribs: next }
      },
      img: (_tagName, attribs) => {
        const next: Record<string, string> = {}
        const src = resolveContentUrl(attribs.src ?? '', 'image', bases, context)
        if (src) next.src = src
        if (attribs.alt) next.alt = attribs.alt
        if (attribs.title) next.title = attribs.title
        if (attribs.width) next.width = attribs.width
        if (attribs.height) next.height = attribs.height
        if (attribs.align) next.align = attribs.align
        next.loading = 'lazy'
        next.decoding = 'async'
        return { tagName: 'img', attribs: next }
      },
      input: (_tagName, attribs) => {
        if ((attribs.type ?? '').toLowerCase() === 'checkbox') {
          const next: Record<string, string> = { type: 'checkbox', disabled: 'disabled' }
          if ('checked' in attribs) next.checked = 'checked'
          return { tagName: 'input', attribs: next }
        }
        return { tagName: 'span', attribs: {} }
      }
    }
  })

  // Images without a usable source would render as broken icons; drop them.
  return clean.replace(/<img(?![^>]*\bsrc=)[^>]*>/gi, '')
}
