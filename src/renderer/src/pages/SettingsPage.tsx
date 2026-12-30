import { useState } from 'react'
import {
  Blocks,
  Check,
  CheckCircle2,
  ExternalLink,
  FolderCog,
  FolderOpen,
  HardDriveDownload,
  Info,
  Layers,
  Loader2,
  Minus,
  Monitor,
  Moon,
  Palette,
  Plus,
  Store,
  Sun
} from 'lucide-react'
import type { AppInfo, AppSettings, MarketplaceSource, SettingsPatch, ThemeMode } from '@shared/types'
import { PLATFORMS, platformLabel } from '@shared/platforms'
import { sourceHomeUrl, sourceLabel } from '@shared/sources'
import { Logo } from '../components/Logo'
import type { ToastInput } from '../hooks/useToasts'
import { cleanErrorMessage, cx } from '../lib/ui'

interface SettingsPageProps {
  settings: AppSettings
  appInfo: AppInfo
  hostPlatform: string
  onUpdate: (patch: SettingsPatch) => Promise<AppSettings | null>
  onOpenDownloadFolder: () => void | Promise<void>
  pushToast: (toast: ToastInput) => void
}

const SOURCE_OPTIONS: Array<{
  value: MarketplaceSource
  label: string
  desc: string
  icon: typeof Store
}> = [
  {
    value: 'marketplace',
    label: 'VS Code Marketplace',
    desc: '微软官方扩展市场，扩展数量与历史版本最完整，覆盖全部平台变体。',
    icon: Store
  },
  {
    value: 'openvsx',
    label: 'Open VSX',
    desc: 'Eclipse 基金会的开源扩展市场，适合 VS Code 兼容编辑器与开源扩展生态。',
    icon: Blocks
  }
]

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string; desc: string; icon: typeof Moon }> = [
  { value: 'dark', label: '深色', desc: '深邃专注，适合夜间与低光环境', icon: Moon },
  { value: 'light', label: '浅色', desc: '明亮清爽，适合白天与高亮环境', icon: Sun },
  { value: 'system', label: '跟随系统', desc: '随系统外观自动切换', icon: Monitor }
]

export function SettingsPage({
  settings,
  appInfo,
  hostPlatform,
  onUpdate,
  onOpenDownloadFolder,
  pushToast
}: SettingsPageProps) {
  const [choosing, setChoosing] = useState(false)

  const handleChooseDirectory = async (): Promise<void> => {
    setChoosing(true)
    try {
      const selected = await window.vsixHarbor.settings.chooseDirectory()
      if (selected) {
        const next = await onUpdate({ downloadDir: selected })
        if (next) {
          pushToast({ kind: 'success', title: '下载目录已更新', message: next.downloadDir })
        }
      }
    } catch (caught) {
      pushToast({ kind: 'error', title: '选择目录失败', message: cleanErrorMessage(caught) })
    } finally {
      setChoosing(false)
    }
  }

  const handleSourceChange = async (nextSource: MarketplaceSource): Promise<void> => {
    if (nextSource === settings.source) return
    const next = await onUpdate({ source: nextSource })
    if (next) {
      pushToast({
        kind: 'success',
        title: '已切换扩展源',
        message:
          nextSource === 'openvsx'
            ? '后续搜索与下载将使用 Open VSX'
            : '后续搜索与下载将使用 VS Code Marketplace'
      })
    }
  }

  const openMarketplace = async (): Promise<void> => {
    try {
      await window.vsixHarbor.shell.openExternal(sourceHomeUrl(settings.source))
    } catch (caught) {
      pushToast({ kind: 'error', title: '无法打开链接', message: cleanErrorMessage(caught) })
    }
  }

  return (
    <div className="page settings-page">
      <div className="page-head">
        <div>
          <h1 className="page-title">设置</h1>
          <p className="page-subtitle">调整扩展源、下载目录、并发数量、默认目标平台与界面外观。</p>
        </div>
        <div className="autosave-hint">
          <CheckCircle2 size={15} strokeWidth={2} />
          所有更改都会自动保存
        </div>
      </div>

      <section className="settings-card">
        <h2 className="settings-card-title">
          <span className="settings-card-icon">
            <Layers size={16} strokeWidth={2} />
          </span>
          扩展源
        </h2>
        <p className="settings-card-desc">
          选择从哪个扩展市场搜索与下载 VSIX。切换后“发现扩展”会立即按新的扩展源重新加载，已加入队列或已下载的任务不受影响。
        </p>
        <div className="theme-options source-options" role="radiogroup" aria-label="扩展源">
          {SOURCE_OPTIONS.map((option) => {
            const Icon = option.icon
            const active = settings.source === option.value
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={active}
                className={cx(
                  'theme-option',
                  active && 'active',
                  option.value === 'openvsx' && 'openvsx-option'
                )}
                onClick={() => void handleSourceChange(option.value)}
              >
                <span className="theme-option-icon">
                  <Icon size={18} strokeWidth={1.9} />
                </span>
                <span className="theme-option-text">
                  <span className="theme-option-title">
                    {option.label}
                    {active && <Check size={14} strokeWidth={2.4} className="theme-option-check" />}
                  </span>
                  <span className="theme-option-desc">{option.desc}</span>
                </span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="settings-card">
        <h2 className="settings-card-title">
          <span className="settings-card-icon">
            <HardDriveDownload size={16} strokeWidth={2} />
          </span>
          下载
        </h2>

        <div className="setting-row dir-row">
          <div className="setting-info">
            <div className="setting-label">保存位置</div>
            <div className="setting-desc">
              VSIX 安装包会保存到这个目录。遇到同名文件时会自动追加序号，不会覆盖已有安装包。
            </div>
          </div>
          <div className="dir-control">
            <div className="dir-path-box" title={settings.downloadDir}>
              <FolderOpen size={15} strokeWidth={1.9} />
              <span>{settings.downloadDir}</span>
            </div>
            <div className="dir-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void handleChooseDirectory()}
                disabled={choosing}
              >
                {choosing ? (
                  <Loader2 size={15} className="spin" />
                ) : (
                  <FolderCog size={15} strokeWidth={1.9} />
                )}
                {choosing ? '正在选择…' : '更改目录'}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => void onOpenDownloadFolder()}
              >
                <FolderOpen size={15} strokeWidth={1.9} />
                打开目录
              </button>
            </div>
          </div>
        </div>

        <div className="setting-row">
          <div className="setting-info">
            <div className="setting-label">并发下载数</div>
            <div className="setting-desc">
              同时进行的下载任务数量，超出的扩展会排队等待。当前最多同时下载{' '}
              {settings.concurrency} 个任务。
            </div>
          </div>
          <div className="setting-control">
            <div className="stepper" role="group" aria-label="并发下载数">
              <button
                type="button"
                className="stepper-btn"
                aria-label="减少并发下载数"
                disabled={settings.concurrency <= 1}
                onClick={() => void onUpdate({ concurrency: settings.concurrency - 1 })}
              >
                <Minus size={15} strokeWidth={2.2} />
              </button>
              <span className="stepper-value" aria-live="polite">
                {settings.concurrency}
              </span>
              <button
                type="button"
                className="stepper-btn"
                aria-label="增加并发下载数"
                disabled={settings.concurrency >= 6}
                onClick={() => void onUpdate({ concurrency: settings.concurrency + 1 })}
              >
                <Plus size={15} strokeWidth={2.2} />
              </button>
            </div>
          </div>
        </div>

        <div className="setting-row">
          <div className="setting-info">
            <div className="setting-label">默认目标平台</div>
            <div className="setting-desc">
              打开扩展详情时优先选中的目标平台。自动识别会匹配当前系统；若所选版本没有该平台，会自动回退到通用版本或当前系统平台。
            </div>
          </div>
          <div className="setting-control">
            <div className="select-wrap settings-select">
              <select
                aria-label="默认目标平台"
                value={settings.defaultPlatform}
                onChange={(event) => void onUpdate({ defaultPlatform: event.target.value })}
              >
                <option value="auto">自动识别（当前：{platformLabel(hostPlatform)}）</option>
                {PLATFORMS.map((platform) => (
                  <option key={platform.id} value={platform.id}>
                    {platform.label}
                  </option>
                ))}
              </select>
              <Layers size={15} className="select-chevron" />
            </div>
          </div>
        </div>
      </section>

      <section className="settings-card">
        <h2 className="settings-card-title">
          <span className="settings-card-icon">
            <Palette size={16} strokeWidth={2} />
          </span>
          外观
        </h2>
        <div className="theme-options" role="radiogroup" aria-label="外观主题">
          {THEME_OPTIONS.map((option) => {
            const Icon = option.icon
            const active = settings.theme === option.value
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={active}
                className={cx('theme-option', active && 'active')}
                onClick={() => void onUpdate({ theme: option.value })}
              >
                <span className="theme-option-icon">
                  <Icon size={18} strokeWidth={1.9} />
                </span>
                <span className="theme-option-text">
                  <span className="theme-option-title">
                    {option.label}
                    {active && <Check size={14} strokeWidth={2.4} className="theme-option-check" />}
                  </span>
                  <span className="theme-option-desc">{option.desc}</span>
                </span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="settings-card about-card">
        <div className="about-head">
          <Logo size={56} />
          <div>
            <div className="about-name">
              VSIX Harbor
              <span className="version-pill">v{appInfo.version}</span>
            </div>
            <div className="about-tagline">VS Code 扩展离线下载器</div>
          </div>
        </div>
        <p className="about-desc">
          一款简洁、跨平台的桌面工具：在 VS Code Marketplace 与 Open VSX 之间自由切换，搜索扩展并选择任意历史版本与目标平台，把
          VSIX 安装包保存到本地，方便离线安装或拷贝到内网与其他设备。
        </p>
        <div className="about-meta">
          <span>
            <strong>运行环境</strong> Electron {appInfo.electron} · Chromium {appInfo.chrome}
          </span>
          <span>
            <strong>系统平台</strong> {platformLabel(hostPlatform)}（{appInfo.platform} {appInfo.arch}）
          </span>
          <span>
            <strong>当前扩展源</strong> {sourceLabel(settings.source)}
          </span>
        </div>
        <div className="about-actions">
          <button type="button" className="btn btn-secondary" onClick={() => void openMarketplace()}>
            <ExternalLink size={15} strokeWidth={1.9} />
            {settings.source === 'openvsx' ? '打开 Open VSX' : '打开 Marketplace'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void onOpenDownloadFolder()}
          >
            <FolderOpen size={15} strokeWidth={1.9} />
            打开下载目录
          </button>
        </div>
        <p className="about-note">
          <Info size={13} strokeWidth={1.9} />
          VSIX Harbor 与 Microsoft 无关联。所有扩展的知识产权归其各自作者所有，请遵守对应扩展的许可协议。
        </p>
      </section>
    </div>
  )
}
