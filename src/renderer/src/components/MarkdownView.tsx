import { useCallback } from 'react'
import type { MouseEvent } from 'react'

function headingSlug(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
}

export function MarkdownView({ html }: { html: string }) {
  const handleClick = useCallback((event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null
    const anchor = target?.closest('a')
    if (!anchor) return
    const rawHref = anchor.getAttribute('href') ?? ''
    if (!rawHref) {
      event.preventDefault()
      return
    }
    if (rawHref.startsWith('#')) {
      event.preventDefault()
      let id = rawHref.slice(1)
      try {
        id = decodeURIComponent(id)
      } catch {
        // keep the raw fragment
      }
      const root = event.currentTarget
      const nodes = Array.from(root.querySelectorAll<HTMLElement>('[id], [name]'))
      let element = nodes.find((node) => node.id === id || node.getAttribute('name') === id)
      if (!element) {
        // Markdown headings do not carry GitHub-style ids; match "#some-heading" by text.
        const wanted = id.toLowerCase()
        const headings = Array.from(root.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6'))
        element = headings.find((heading) => headingSlug(heading.textContent ?? '') === wanted)
      }
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
      return
    }
    event.preventDefault()
    const absolute = anchor.href
    if (/^(https?:|mailto:)/i.test(absolute)) {
      void window.vsixHarbor.shell.openExternal(absolute).catch(() => undefined)
    }
  }, [])

  // The HTML is produced in the main process via marked + sanitize-html with a strict
  // tag/attribute/scheme allowlist, so rendering it here does not expose raw remote HTML.
  return (
    <div
      className="markdown-body"
      onClick={handleClick}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
