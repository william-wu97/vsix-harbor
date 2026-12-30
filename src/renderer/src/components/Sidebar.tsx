import { Compass, Download, FolderOpen, History, Monitor, Moon, Settings, Sun } from 'lucide-react'
import type { ThemeMode } from '@shared/types'
import { cx } from '../lib/ui'

export type ViewKey = 'discover' | 'queue' | 'library' | 'settings'

interface SidebarProps {
  view: ViewKey
  activeCount: number
  failedCount: number
  completedCount: number
  downloadDir: string
  theme: ThemeMode
  version: string
  onNavigate: (view: ViewKey) => void
  onThemeChange: (theme: ThemeMode) => void
  onOpenDownloadFolder: () => void
}

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string; icon: typeof Monitor }> = [
  { value: 'system', label: '跟随系统', icon: Monitor },
  { value: 'light', label: '浅色外观', icon: Sun },
  { value: 'dark', label: '深色外观', icon: Moon }
]

export function Sidebar({
  view,
  activeCount,
  failedCount,
  completedCount,
  downloadDir,
  theme,
  version,
  onNavigate,
  onThemeChange,
  onOpenDownloadFolder
}: SidebarProps) {
  const queueBadge = activeCount + failedCount

  const navItems: Array<{
    key: ViewKey
    label: string
    icon: typeof Compass
    badge?: number
    badgeTone?: 'accent' | 'danger'
    trailing?: string
  }> = [
    { key: 'discover', label: '发现扩展', icon: Compass },
    {
      key: 'queue',
      label: '下载队列',
      icon: Download,
      badge: queueBadge > 0 ? queueBadge : undefined,
      badgeTone: activeCount === 0 && failedCount > 0 ? 'danger' : 'accent'
    },
    {
      key: 'library',
      label: '下载记录',
      icon: History,
      trailing: completedCount > 0 ? String(completedCount) : undefined
    },
    { key: 'settings', label: '设置', icon: Settings }
  ]

  return (
    <aside className="sidebar">
      <div className="side-section-label">工作台</div>
      <nav className="nav" aria-label="主导航">
        {navItems.map((item) => {
          const Icon = item.icon
          const active = view === item.key
          return (
            <button
              key={item.key}
              type="button"
              className={cx('nav-item', active && 'active')}
              aria-current={active ? 'page' : undefined}
              onClick={() => onNavigate(item.key)}
            >
              <Icon size={18} strokeWidth={1.9} className="nav-icon" />
              <span className="nav-label">{item.label}</span>
              {item.badge !== undefined && (
                <span className={cx('nav-badge', item.badgeTone === 'danger' && 'danger')}>
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
              {item.trailing && <span className="nav-count">{item.trailing}</span>}
            </button>
          )
        })}
      </nav>

      <div className="sidebar-spacer" />

      <div className="dir-card">
        <div className="dir-card-label">
          <FolderOpen size={13} strokeWidth={2} />
          <span>下载目录</span>
        </div>
        <div className="dir-path" title={downloadDir}>
          {downloadDir}
        </div>
        <button type="button" className="dir-open-btn" onClick={onOpenDownloadFolder}>
          <FolderOpen size={14} strokeWidth={1.9} />
          <span>打开文件夹</span>
        </button>
      </div>

      <div className="theme-block">
        <div className="theme-label">外观</div>
        <div className="theme-switch" role="group" aria-label="外观主题">
          {THEME_OPTIONS.map((option) => {
            const Icon = option.icon
            return (
              <button
                key={option.value}
                type="button"
                className={cx('theme-btn', theme === option.value && 'active')}
                title={option.label}
                aria-label={option.label}
                aria-pressed={theme === option.value}
                onClick={() => onThemeChange(option.value)}
              >
                <Icon size={15} strokeWidth={1.9} />
              </button>
            )
          })}
        </div>
      </div>

      <div className="sidebar-version">v{version || '1.0.0'} · VSIX Harbor</div>
    </aside>
  )
}
