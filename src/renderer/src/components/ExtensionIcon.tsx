import { useEffect, useState } from 'react'
import { cx } from '../lib/ui'

interface ExtensionIconProps {
  src?: string
  name: string
  size?: number
  radius?: number
  className?: string
}

const FALLBACK_PALETTES = 5

function fallbackPalette(name: string): number {
  let hash = 0
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) >>> 0
  }
  return hash % FALLBACK_PALETTES
}

export function ExtensionIcon({ src, name, size = 52, radius = 12, className }: ExtensionIconProps) {
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    setFailed(false)
    setLoaded(false)
  }, [src])

  const style = { width: size, height: size, borderRadius: radius }
  const letter = (name.trim()[0] ?? '?').toUpperCase()
  const palette = fallbackPalette(name)
  const showImage = Boolean(src) && !failed

  return (
    <div
      className={cx(
        'ext-icon',
        `fallback-${palette}`,
        showImage && loaded && 'has-image',
        className
      )}
      style={style}
      aria-hidden="true"
    >
      <span className="ext-icon-letter" style={{ fontSize: Math.max(13, Math.round(size * 0.4)) }}>
        {letter}
      </span>
      {showImage && (
        <img
          className={cx('ext-icon-img', loaded && 'loaded')}
          src={src}
          alt=""
          draggable={false}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  )
}
