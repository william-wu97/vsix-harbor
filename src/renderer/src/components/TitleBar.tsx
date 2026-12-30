import { useEffect, useState } from 'react'
import { Copy, Minus, Square, X } from 'lucide-react'
import { Logo } from './Logo'

export function TitleBar() {
  const isMac = window.vsixHarbor.platform === 'darwin'
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    if (isMac) return
    let active = true
    void window.vsixHarbor.window
      .isMaximized()
      .then((value) => {
        if (active) setMaximized(value)
      })
      .catch(() => undefined)
    const unsubscribe = window.vsixHarbor.window.onMaximizeChange(setMaximized)
    return () => {
      active = false
      unsubscribe()
    }
  }, [isMac])

  return (
    <header
      className={`titlebar ${isMac ? 'is-mac' : ''}`}
      onDoubleClick={isMac ? undefined : () => window.vsixHarbor.window.toggleMaximize()}
    >
      <div className="titlebar-brand">
        <Logo size={24} />
        <span className="titlebar-name">VSIX Harbor</span>
        <span className="titlebar-tag">VS Code 扩展下载器</span>
      </div>

      {!isMac && (
        <div className="window-controls" onDoubleClick={(event) => event.stopPropagation()}>
          <button
            type="button"
            className="window-btn"
            aria-label="最小化"
            title="最小化"
            onClick={() => window.vsixHarbor.window.minimize()}
          >
            <Minus size={16} strokeWidth={1.8} />
          </button>
          <button
            type="button"
            className="window-btn"
            aria-label={maximized ? '还原' : '最大化'}
            title={maximized ? '还原' : '最大化'}
            onClick={() => window.vsixHarbor.window.toggleMaximize()}
          >
            {maximized ? (
              <Copy size={14} strokeWidth={1.8} style={{ transform: 'scaleX(-1)' }} />
            ) : (
              <Square size={13} strokeWidth={1.8} />
            )}
          </button>
          <button
            type="button"
            className="window-btn close"
            aria-label="关闭"
            title="关闭"
            onClick={() => window.vsixHarbor.window.close()}
          >
            <X size={17} strokeWidth={1.8} />
          </button>
        </div>
      )}
    </header>
  )
}
