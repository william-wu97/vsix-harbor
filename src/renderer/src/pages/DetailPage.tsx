import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  BookOpen,
  Bug,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Globe,
  History,
  Info,
  Layers,
  Loader2,
  MessageCircle,
  RefreshCw,
  Star,
  Tag
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type {
  DownloadTask,
  EnqueueRequest,
  ExtensionDetail,
  ExtensionLinks,
  MarketplaceSource
} from '@shared/types'
import { platformLabel } from '@shared/platforms'
import { normalizeSource, sourceLabel, sourceShortLabel } from '@shared/sources'
import {
  formatCompactNumber,
  formatDate,
  formatExactNumber
} from '@shared/format'
import { safeHttpUrl } from '@shared/url'
import type { ToastInput } from '../hooks/useToasts'
import { ExtensionIcon } from '../components/ExtensionIcon'
import { MarkdownView } from '../components/MarkdownView'
import { categoryLabel, cleanErrorMessage, cx } from '../lib/ui'
import { choosePlatform, groupVersions, isPlatformCompatible, sortVariants } from '../lib/versions'

interface DetailPageProps {
  extensionId: string
  source: MarketplaceSource
  hostPlatform: string
  defaultPlatformSetting: 'auto' | string
  downloadDir: string
  tasks: DownloadTask[]
  onBack: () => void
  onOpenDetail: (id: string) => void
  onEnqueue: (request: EnqueueRequest) => Promise<{ ok: boolean; error?: string }>
  onOpenQueue: () => void
  pushToast: (toast: ToastInput) => void
}

interface ExternalLinkItem {
  label: string
  url: string
  icon: LucideIcon
}

function buildExternalLinks(links: ExtensionLinks): ExternalLinkItem[] {
  const candidates: Array<{ label: string; url?: string; icon: LucideIcon }> = [
    { label: '源代码仓库', url: safeHttpUrl(links.repository), icon: Globe },
    { label: '项目主页', url: safeHttpUrl(links.homepage), icon: Globe },
    { label: '问题反馈', url: safeHttpUrl(links.support), icon: Bug },
    { label: '许可证', url: safeHttpUrl(links.license), icon: FileText },
    { label: '社区问答', url: safeHttpUrl(links.qna), icon: MessageCircle }
  ]
  const seen = new Set<string>()
  const result: ExternalLinkItem[] = []
  for (const item of candidates) {
    if (!item.url || seen.has(item.url)) continue
    seen.add(item.url)
    result.push({ label: item.label, url: item.url, icon: item.icon })
  }
  return result
}

export function DetailPage({
  extensionId,
  source,
  hostPlatform,
  defaultPlatformSetting,
  downloadDir,
  tasks,
  onBack,
  onOpenDetail,
  onEnqueue,
  onOpenQueue,
  pushToast
}: DetailPageProps) {
  const [detail, setDetail] = useState<ExtensionDetail | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [selectedVersion, setSelectedVersion] = useState('')
  const [selectedPlatform, setSelectedPlatform] = useState('')
  const [platformLoading, setPlatformLoading] = useState(false)
  const [platformError, setPlatformError] = useState<string | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [tab, setTab] = useState<'readme' | 'changelog'>('readme')
  const [changelogState, setChangelogState] = useState<{
    key: string
    status: 'idle' | 'loading' | 'ready' | 'error'
    html: string | null
    error: string | null
  }>({ key: '', status: 'idle', html: null, error: null })
  const [changelogRetry, setChangelogRetry] = useState(0)
  const changelogCache = useRef(new Map<string, string | null>())
  const versionRequestSeq = useRef(0)

  useEffect(() => {
    let active = true
    versionRequestSeq.current += 1
    setStatus('loading')
    setError('')
    setDetail(null)
    setTab('readme')
    setChangelogState({ key: '', status: 'idle', html: null, error: null })
    setPreparing(false)
    setPlatformLoading(false)
    setPlatformError(null)
    setSelectedVersion('')
    setSelectedPlatform('')

    window.vsixHarbor.marketplace
      .getExtension({ extensionId, source, refresh: reloadKey > 0 })
      .then((data) => {
        if (!active) return
        const loadedGroups = groupVersions(data.versions)
        const latestGroup = loadedGroups[0]
        const latestVersion = data.versionList?.[0] ?? latestGroup?.version ?? ''
        const versionGroup =
          loadedGroups.find((group) => group.version === latestVersion) ?? latestGroup
        const variants = versionGroup?.variants ?? []
        setDetail(data)
        setSelectedVersion(latestVersion)
        setSelectedPlatform(
          variants.length > 0
            ? choosePlatform(variants, hostPlatform, defaultPlatformSetting)
            : ''
        )
        setStatus('ready')
      })
      .catch((caught) => {
        if (!active) return
        setError(cleanErrorMessage(caught))
        setStatus('error')
      })

    return () => {
      active = false
      versionRequestSeq.current += 1
    }
    // hostPlatform and defaultPlatformSetting are stable app-level values
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extensionId, source, reloadKey])

  const groups = useMemo(() => groupVersions(detail?.versions ?? []), [detail])
  const versionOptions = useMemo(() => {
    if (!detail) return []
    const loaded = new Map(groups.map((group) => [group.version, group]))
    if (detail.versionList && detail.versionList.length > 0) {
      return detail.versionList.map((version) => ({ version, group: loaded.get(version) }))
    }
    return groups.map((group) => ({ version: group.version, group }))
  }, [detail, groups])
  const selectedOption = versionOptions.find((option) => option.version === selectedVersion)
  const selectedGroup = selectedOption?.group
  const platformOptions = useMemo(
    () => sortVariants(selectedGroup?.variants ?? [], hostPlatform, defaultPlatformSetting),
    [selectedGroup, hostPlatform, defaultPlatformSetting]
  )
  const selectedVariant =
    selectedGroup?.variants.find((variant) => variant.targetPlatform === selectedPlatform) ??
    (selectedGroup?.variants.length === 1 ? selectedGroup.variants[0] : undefined)
  const activePlatform = selectedVariant?.targetPlatform ?? ''

  const changelogKey =
    detail && selectedVersion && activePlatform
      ? `${detail.id}@${selectedVersion}@${activePlatform}`
      : ''

  useEffect(() => {
    if (tab !== 'changelog' || !detail || !changelogKey || !activePlatform) return
    const cache = changelogCache.current
    if (cache.has(changelogKey)) {
      setChangelogState({
        key: changelogKey,
        status: 'ready',
        html: cache.get(changelogKey) ?? null,
        error: null
      })
      return
    }
    let active = true
    setChangelogState({ key: changelogKey, status: 'loading', html: null, error: null })
    window.vsixHarbor.marketplace
      .getChangelog({
        source: detail.source,
        extensionId: detail.id,
        version: selectedVersion,
        targetPlatform: activePlatform
      })
      .then((html) => {
        if (!active) return
        cache.set(changelogKey, html)
        setChangelogState({ key: changelogKey, status: 'ready', html, error: null })
      })
      .catch((caught) => {
        if (active) {
          setChangelogState({
            key: changelogKey,
            status: 'error',
            html: null,
            error: cleanErrorMessage(caught)
          })
        }
      })
    return () => {
      active = false
    }
  }, [tab, detail, selectedVersion, activePlatform, changelogKey, changelogRetry])

  const relatedLinks = useMemo(() => {
    if (!detail) return []
    const fromVariant = selectedVariant?.links ?? {}
    const fallback = detail.versions.find(
      (version) => version.links.repository || version.links.support || version.links.homepage
    )?.links
    const merged: ExtensionLinks = {
      repository: fromVariant.repository ?? fallback?.repository,
      homepage: fromVariant.homepage ?? fallback?.homepage,
      support: fromVariant.support ?? fallback?.support,
      license: fromVariant.license ?? fallback?.license,
      qna: fromVariant.qna ?? fallback?.qna
    }
    return buildExternalLinks(merged)
  }, [detail, selectedVariant])

  const taskMatches = (task: DownloadTask): boolean =>
    Boolean(detail) &&
    normalizeSource(task.source) === detail?.source &&
    task.extensionId.toLowerCase() === (detail?.id ?? '').toLowerCase() &&
    task.version === selectedVersion &&
    task.targetPlatform === activePlatform

  const activeTask =
    detail && activePlatform
      ? tasks.find(
          (task) => taskMatches(task) && (task.status === 'queued' || task.status === 'downloading')
        )
      : undefined
  const completedBefore =
    detail && activePlatform
      ? tasks.some((task) => taskMatches(task) && task.status === 'completed')
      : false

  const handleVersionChange = (nextVersion: string): void => {
    if (!detail) return
    const option = versionOptions.find((item) => item.version === nextVersion)
    versionRequestSeq.current += 1
    const requestId = versionRequestSeq.current
    const previousPlatform = selectedPlatform
    setPlatformError(null)
    setSelectedVersion(nextVersion)

    if (option?.group) {
      setPlatformLoading(false)
      const variants = option.group.variants
      const keepCurrent =
        Boolean(previousPlatform) &&
        variants.some((variant) => variant.targetPlatform === previousPlatform)
      setSelectedPlatform(
        variants.length === 0
          ? ''
          : keepCurrent
            ? previousPlatform
            : choosePlatform(variants, hostPlatform, defaultPlatformSetting)
      )
      return
    }

    // Open VSX exposes platform download maps per version, so fetch it on demand.
    setPlatformLoading(true)
    setSelectedPlatform('')
    window.vsixHarbor.marketplace
      .getVersion({ source: detail.source, extensionId: detail.id, version: nextVersion })
      .then((variants) => {
        if (requestId !== versionRequestSeq.current) return
        setDetail((previous) => {
          if (!previous) return previous
          const existing = new Set(
            previous.versions.map((variant) => `${variant.version}@${variant.targetPlatform}`)
          )
          const merged = [...previous.versions]
          for (const variant of variants) {
            const key = `${variant.version}@${variant.targetPlatform}`
            if (!existing.has(key)) {
              existing.add(key)
              merged.push(variant)
            }
          }
          return { ...previous, versions: merged }
        })
        const keepCurrent =
          Boolean(previousPlatform) &&
          variants.some((variant) => variant.targetPlatform === previousPlatform)
        setSelectedPlatform(
          variants.length === 0
            ? ''
            : keepCurrent
              ? previousPlatform
              : choosePlatform(variants, hostPlatform, defaultPlatformSetting)
        )
        setPlatformLoading(false)
        setPlatformError(null)
      })
      .catch((caught) => {
        if (requestId !== versionRequestSeq.current) return
        setPlatformError(cleanErrorMessage(caught))
        setPlatformLoading(false)
      })
  }

  const openExternal = async (url: string): Promise<void> => {
    try {
      await window.vsixHarbor.shell.openExternal(url)
    } catch (caught) {
      pushToast({ kind: 'error', title: '无法打开链接', message: cleanErrorMessage(caught) })
    }
  }

  const copyId = async (): Promise<void> => {
    if (!detail) return
    try {
      await window.vsixHarbor.clipboard.writeText(detail.id)
      pushToast({ kind: 'success', title: '已复制扩展标识', message: detail.id })
    } catch (caught) {
      pushToast({ kind: 'error', title: '复制失败', message: cleanErrorMessage(caught) })
    }
  }

  const handleDownload = async (): Promise<void> => {
    if (!detail || !selectedVariant || !activePlatform || preparing || activeTask) return
    setPreparing(true)
    try {
      const result = await onEnqueue({
        source: detail.source,
        extensionId: detail.id,
        version: selectedVariant.version,
        targetPlatform: activePlatform
      })
      if (!result.ok && result.error) {
        pushToast({ kind: 'error', title: '无法加入下载队列', message: result.error })
      }
    } catch (caught) {
      pushToast({ kind: 'error', title: '无法加入下载队列', message: cleanErrorMessage(caught) })
    } finally {
      setPreparing(false)
    }
  }

  const topbar = (
    <div className="detail-topbar">
      <button type="button" className="btn btn-ghost btn-sm back-btn" onClick={onBack}>
        <ArrowLeft size={16} strokeWidth={2} />
        返回
      </button>
      <div className="breadcrumb" title={extensionId}>
        <span>发现扩展</span>
        <ChevronRight size={13} strokeWidth={2} />
        <span className="current">{detail?.id ?? extensionId}</span>
      </div>
    </div>
  )

  if (status === 'loading') {
    return (
      <div className="page detail-page">
        {topbar}
        <DetailSkeleton />
      </div>
    )
  }

  if (status === 'error' || !detail) {
    return (
      <div className="page detail-page">
        {topbar}
        <div className="empty-state error-state">
          <div className="empty-icon error">
            <AlertCircle size={30} strokeWidth={1.7} />
          </div>
          <h3 className="empty-title">无法加载扩展详情</h3>
          <p className="empty-desc">{error || '扩展信息加载失败，请稍后重试。'}</p>
          <div className="empty-action">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setReloadKey((value) => value + 1)}
            >
              <RefreshCw size={15} strokeWidth={2} />
              重试
            </button>
            <button type="button" className="btn btn-secondary" onClick={onBack}>
              返回
            </button>
          </div>
        </div>
      </div>
    )
  }

  const selectedVersionIndex = versionOptions.findIndex((option) => option.version === selectedVersion)
  const taskProgress =
    activeTask && activeTask.total > 0
      ? Math.min(100, Math.round((activeTask.received / activeTask.total) * 100))
      : null
  const changelogMatches = changelogState.key === changelogKey
  const changelogLoading =
    !changelogMatches || changelogState.status === 'idle' || changelogState.status === 'loading'
  const changelogError = changelogMatches ? changelogState.error : null
  const changelogHtml = changelogMatches ? changelogState.html : null

  return (
    <div className="page detail-page">
      {topbar}

      <div className="detail-grid">
        <section className="hero-card">
          <div className="hero-main">
            <ExtensionIcon src={detail.iconUrl} name={detail.displayName} size={92} radius={22} />
            <div className="hero-info">
              <div className="hero-title-row">
                <h1 className="hero-title">{detail.displayName}</h1>
                <div className="hero-title-actions">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copyId()}>
                    <Copy size={14} strokeWidth={2} />
                    复制标识
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void openExternal(detail.marketplaceUrl)}
                  >
                    <ExternalLink size={14} strokeWidth={2} />
                    {sourceShortLabel(detail.source)}
                  </button>
                </div>
              </div>

              <div className="hero-publisher">
                <span className="pub-display">{detail.publisherDisplayName}</span>
                {detail.publisherVerified && (
                  <span className="verified-chip">
                    <BadgeCheck size={14} strokeWidth={2} />
                    已验证发布者
                  </span>
                )}
                <span className={cx('chip source-chip', detail.source === 'openvsx' && 'openvsx')}>
                  {sourceLabel(detail.source)}
                </span>
                <span className="pub-id">{detail.id}</span>
              </div>

              <p className="hero-desc">{detail.shortDescription || '该扩展暂无简介。'}</p>

              {detail.categories.length > 0 && (
                <div className="hero-tags">
                  {detail.categories.map((category) => (
                    <span key={category} className="chip category-chip">
                      <Tag size={12} strokeWidth={2} />
                      {categoryLabel(category)}
                    </span>
                  ))}
                </div>
              )}

              <div className="hero-stats">
                <div className="hero-stat">
                  <div className="hero-stat-icon">
                    <Download size={16} strokeWidth={2} />
                  </div>
                  <div>
                    <div className="hero-stat-value" title={`${formatExactNumber(detail.installs)} 次安装`}>
                      {formatCompactNumber(detail.installs)}
                    </div>
                    <div className="hero-stat-label">安装量</div>
                  </div>
                </div>
                <div className="hero-stat">
                  <div className="hero-stat-icon">
                    <Star size={16} strokeWidth={2} />
                  </div>
                  <div>
                    <div className="hero-stat-value">
                      {detail.rating > 0 ? detail.rating.toFixed(1) : '—'}
                    </div>
                    <div className="hero-stat-label">
                      {detail.rating > 0 ? `${formatExactNumber(detail.ratingCount)} 个评分` : '暂无评分'}
                    </div>
                  </div>
                </div>
                <div className="hero-stat">
                  <div className="hero-stat-icon">
                    <Clock size={16} strokeWidth={2} />
                  </div>
                  <div>
                    <div className="hero-stat-value">{formatDate(detail.lastUpdated)}</div>
                    <div className="hero-stat-label">最近更新</div>
                  </div>
                </div>
                <div className="hero-stat">
                  <div className="hero-stat-icon">
                    <Layers size={16} strokeWidth={2} />
                  </div>
                  <div>
                    <div className="hero-stat-value">{versionOptions.length} 个版本</div>
                    <div className="hero-stat-label">
                      最新 v{versionOptions[0]?.version ?? groups[0]?.version ?? '—'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="readme-card">
          <div className="readme-tabs" role="tablist" aria-label="扩展内容">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'readme'}
              className={cx('readme-tab', tab === 'readme' && 'active')}
              onClick={() => setTab('readme')}
            >
              <BookOpen size={15} strokeWidth={1.9} />
              说明文档
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'changelog'}
              className={cx('readme-tab', tab === 'changelog' && 'active')}
              onClick={() => setTab('changelog')}
            >
              <History size={15} strokeWidth={1.9} />
              更新日志
            </button>
          </div>
          <div className="readme-body">
            {tab === 'readme' ? (
              detail.readmeHtml ? (
                <MarkdownView html={detail.readmeHtml} />
              ) : (
                <div className="readme-message">
                  <div className={cx('readme-message-icon', detail.readmeError && 'error')}>
                    {detail.readmeError ? (
                      <AlertCircle size={20} strokeWidth={1.9} />
                    ) : (
                      <FileText size={20} strokeWidth={1.9} />
                    )}
                  </div>
                  <div>
                    <strong>{detail.readmeError ? '说明文档加载失败' : '暂无说明文档'}</strong>
                    <p>
                      {detail.readmeError ??
                        `该扩展的作者没有在 ${sourceLabel(detail.source)} 提供说明文档，你仍然可以直接下载 VSIX 安装包。`}
                    </p>
                    {detail.readmeError && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setReloadKey((value) => value + 1)}
                      >
                        <RefreshCw size={13} strokeWidth={2} />
                        重新加载
                      </button>
                    )}
                  </div>
                </div>
              )
            ) : changelogLoading ? (
              <div className="readme-loading">
                <Loader2 size={20} className="spin" />
                <span>正在加载更新日志…</span>
              </div>
            ) : changelogError ? (
              <div className="readme-message">
                <div className="readme-message-icon error">
                  <AlertCircle size={20} strokeWidth={1.9} />
                </div>
                <div>
                  <strong>更新日志加载失败</strong>
                  <p>{changelogError}</p>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setChangelogRetry((value) => value + 1)}
                  >
                    <RefreshCw size={13} strokeWidth={2} />
                    重试
                  </button>
                </div>
              </div>
            ) : changelogHtml ? (
              <MarkdownView html={changelogHtml} />
            ) : (
              <div className="readme-message">
                <div className="readme-message-icon">
                  <History size={20} strokeWidth={1.9} />
                </div>
                <div>
                  <strong>暂无更新日志</strong>
                  <p>当前选择的版本没有提供更新日志内容。</p>
                </div>
              </div>
            )}
          </div>
        </section>

        <aside className="side-col">
          <section className="download-card" aria-label="下载 VSIX">
            <h2 className="card-heading">
              <span className="card-heading-icon">
                <Download size={16} strokeWidth={2} />
              </span>
              下载 VSIX 安装包
            </h2>
            <p className="card-sub">选择版本与目标平台，离线安装包会保存到本地下载目录。</p>

            <div className="field">
              <label className="field-label" htmlFor="version-select">
                <span>版本</span>
                <span className="hint">共 {versionOptions.length} 个版本</span>
              </label>
              <div className="select-wrap">
                <select
                  id="version-select"
                  value={selectedVersion}
                  onChange={(event) => handleVersionChange(event.target.value)}
                >
                  {versionOptions.map((option, index) => (
                    <option key={option.version} value={option.version}>
                      {option.version}
                      {option.group && option.group.variants.length > 1
                        ? ` · ${option.group.variants.length} 个平台`
                        : ''}
                      {index === 0 ? ' · 最新' : ''}
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} className="select-chevron" />
              </div>
              <div className="field-meta">
                {platformLoading ? (
                  <>
                    <Loader2 size={12} className="spin" strokeWidth={2} />
                    <span>正在获取该版本的平台信息…</span>
                  </>
                ) : selectedGroup ? (
                  <>
                    <Clock size={12} strokeWidth={2} />
                    <span>发布于 {formatDate(selectedGroup.lastUpdated)}</span>
                    {selectedVersionIndex > 0 && <span>· 第 {selectedVersionIndex + 1} 新</span>}
                  </>
                ) : (
                  <>
                    <Info size={12} strokeWidth={2} />
                    <span>
                      {platformError ? '平台信息加载失败，可在下方重试' : '该版本没有可下载的安装包'}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="platform-select">
                <span>目标平台</span>
                {platformLoading ? (
                  <span className="hint">加载中…</span>
                ) : platformOptions.length > 1 ? (
                  <span className="hint">{platformOptions.length} 个平台变体</span>
                ) : null}
              </label>
              <div className="select-wrap">
                <select
                  id="platform-select"
                  value={activePlatform}
                  disabled={platformLoading || platformOptions.length === 0}
                  onChange={(event) => setSelectedPlatform(event.target.value)}
                >
                  {platformOptions.length === 0 && (
                    <option value="">
                      {platformLoading ? '正在加载平台信息…' : '暂无可下载的平台'}
                    </option>
                  )}
                  {platformOptions.map((variant) => (
                    <option key={variant.targetPlatform} value={variant.targetPlatform}>
                      {platformLabel(variant.targetPlatform)}
                      {variant.targetPlatform === hostPlatform ? ' · 当前系统' : ''}
                    </option>
                  ))}
                </select>
                {platformLoading ? (
                  <Loader2 size={15} className="spin select-chevron" />
                ) : (
                  <ChevronDown size={16} className="select-chevron" />
                )}
              </div>
              {platformError && (
                <div className="platform-note error">
                  <AlertCircle size={15} strokeWidth={2} />
                  <span>
                    {platformError}{' '}
                    <button
                      type="button"
                      className="text-link inline-retry"
                      onClick={() => handleVersionChange(selectedVersion)}
                    >
                      重试
                    </button>
                  </span>
                </div>
              )}
              {!platformLoading && !platformError && !selectedVariant && (
                <div className="platform-note">
                  <AlertTriangle size={15} strokeWidth={2} />
                  <span>
                    该版本在 {sourceLabel(detail.source)} 上没有可下载的安装包，请选择其他版本。
                  </span>
                </div>
              )}
              {!platformLoading && selectedVariant && !isPlatformCompatible(activePlatform, hostPlatform) && (
                <div className="platform-note">
                  <AlertTriangle size={15} strokeWidth={2} />
                  <span>
                    该安装包面向 {platformLabel(activePlatform)}，与当前系统（
                    {platformLabel(hostPlatform)}）不同，适合拷贝到目标设备离线安装。
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              className="btn btn-primary download-btn"
              onClick={() => void handleDownload()}
              disabled={preparing || Boolean(activeTask) || platformLoading || !selectedVariant}
            >
              {activeTask ? (
                <Check size={18} strokeWidth={2.2} />
              ) : preparing || platformLoading ? (
                <Loader2 size={18} className="spin" />
              ) : (
                <Download size={18} strokeWidth={2.1} />
              )}
              {activeTask
                ? '已在下载队列中'
                : platformLoading
                  ? '正在获取版本信息…'
                  : preparing
                    ? '正在准备…'
                    : !selectedVariant
                      ? '暂无可下载的安装包'
                      : completedBefore
                        ? '再次下载 VSIX'
                        : '下载 VSIX'}
            </button>

            {activeTask && (
              <div className="active-task-box">
                <div className="active-task-row">
                  <span>
                    {activeTask.status === 'downloading' ? '正在下载' : '等待下载'}
                    {taskProgress !== null ? ` · ${taskProgress}%` : ''}
                  </span>
                  <button type="button" className="text-link" onClick={onOpenQueue}>
                    查看下载队列
                  </button>
                </div>
                <div className="mini-progress">
                  <div
                    className={cx(
                      'mini-progress-fill',
                      activeTask.status === 'queued' && 'queued',
                      taskProgress === null && activeTask.status === 'downloading' && 'indeterminate'
                    )}
                    style={
                      taskProgress !== null
                        ? { width: `${Math.max(2, taskProgress)}%` }
                        : undefined
                    }
                  />
                </div>
              </div>
            )}

            {!activeTask && completedBefore && (
              <div className="download-hint">
                <CheckCircle2 size={14} strokeWidth={2} />
                <span>已下载过该版本，再次下载会生成新的副本文件。</span>
              </div>
            )}

            <div className="saved-to" title={downloadDir}>
              <FolderOpen size={13} strokeWidth={1.9} />
              <span>保存至 {downloadDir}</span>
            </div>
          </section>

          <section className="info-card">
            <h2 className="card-heading small">
              <span className="card-heading-icon">
                <Info size={15} strokeWidth={2} />
              </span>
              扩展信息
            </h2>
            <div className="info-list">
              <div className="info-row">
                <span className="info-key">标识符</span>
                <span className="info-val">
                  <code className="mono-id">{detail.id}</code>
                  <button
                    type="button"
                    className="mini-icon-btn"
                    title="复制标识"
                    aria-label="复制扩展标识"
                    onClick={() => void copyId()}
                  >
                    <Copy size={12} strokeWidth={2} />
                  </button>
                </span>
              </div>
              <div className="info-row">
                <span className="info-key">当前版本</span>
                <span className="info-val">
                  v{selectedVariant?.version ?? selectedVersion ?? '—'}
                  {selectedVariant && (
                    <span className="platform-tag">
                      {platformLabel(selectedVariant.targetPlatform)}
                    </span>
                  )}
                </span>
              </div>
              {selectedVariant?.engine && (
                <div className="info-row">
                  <span className="info-key">引擎要求</span>
                  <span className="info-val">
                    VS Code <code className="mono-id">{selectedVariant.engine}</code>
                  </span>
                </div>
              )}
              {detail.versionsTruncated && (
                <div className="info-row">
                  <span className="info-key">提示</span>
                  <span className="info-val">
                    版本列表过长，仅显示 {sourceShortLabel(detail.source)} 返回的部分版本。
                  </span>
                </div>
              )}
              {selectedVariant && selectedVariant.dependencies.length > 0 && (
                <div className="info-row">
                  <span className="info-key">依赖扩展</span>
                  <span className="info-val">
                    <div className="dep-chips">
                      {selectedVariant.dependencies.map((dependency) => (
                        <button
                          key={dependency}
                          type="button"
                          className="dep-chip"
                          title={`查看 ${dependency}`}
                          onClick={() => onOpenDetail(dependency)}
                        >
                          {dependency}
                        </button>
                      ))}
                    </div>
                  </span>
                </div>
              )}
              {selectedVariant && selectedVariant.pack.length > 0 && (
                <div className="info-row">
                  <span className="info-key">扩展包内容</span>
                  <span className="info-val">
                    <div className="dep-chips">
                      {selectedVariant.pack.map((dependency) => (
                        <button
                          key={dependency}
                          type="button"
                          className="dep-chip"
                          title={`查看 ${dependency}`}
                          onClick={() => onOpenDetail(dependency)}
                        >
                          {dependency}
                        </button>
                      ))}
                    </div>
                  </span>
                </div>
              )}
            </div>

            {relatedLinks.length > 0 && (
              <>
                <div className="info-divider" />
                <div className="info-subtitle">相关链接</div>
                <div className="link-buttons">
                  {relatedLinks.map((link) => {
                    const Icon = link.icon
                    return (
                      <button
                        key={link.label + link.url}
                        type="button"
                        className="link-btn"
                        title={link.url}
                        onClick={() => void openExternal(link.url)}
                      >
                        <Icon size={14} strokeWidth={1.9} />
                        <span>{link.label}</span>
                        <ExternalLink size={12} strokeWidth={2} className="ext" />
                      </button>
                    )
                  })}
                </div>
              </>
            )}
          </section>
        </aside>
      </div>
    </div>
  )
}

function DetailSkeleton() {
  return (
    <div className="detail-grid" aria-busy="true" aria-label="正在加载扩展详情">
      <div className="hero-card skeleton-hero">
        <div className="hero-main">
          <div className="sk" style={{ width: 92, height: 92, borderRadius: 22, flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <div className="sk sk-line" style={{ width: '42%', height: 26 }} />
            <div className="sk sk-line" style={{ width: '28%', height: 13, marginTop: 12 }} />
            <div className="sk sk-line" style={{ width: '94%', height: 13, marginTop: 22 }} />
            <div className="sk sk-line" style={{ width: '72%', height: 13, marginTop: 9 }} />
            <div style={{ display: 'flex', gap: 22, marginTop: 28 }}>
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="sk" style={{ width: 108, height: 38, borderRadius: 10 }} />
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="readme-card skeleton-readme">
        <div style={{ display: 'flex', gap: 12, padding: '18px 24px', borderBottom: '1px solid var(--border)' }}>
          <div className="sk" style={{ width: 86, height: 18 }} />
          <div className="sk" style={{ width: 76, height: 18 }} />
        </div>
        <div style={{ padding: '26px 26px 34px' }}>
          <div className="sk sk-line" style={{ width: '48%', height: 22, marginBottom: 20 }} />
          {[96, 100, 86, 92, 64, 0, 90, 98, 78, 54].map((width, index) =>
            width === 0 ? (
              <div key={index} className="sk" style={{ height: 96, margin: '18px 0', borderRadius: 12 }} />
            ) : (
              <div
                key={index}
                className="sk sk-line"
                style={{ width: `${width}%`, height: 12, marginBottom: 11 }}
              />
            )
          )}
        </div>
      </div>

      <div className="side-col">
        <div className="download-card">
          <div className="sk sk-line" style={{ width: '56%', height: 18, marginBottom: 12 }} />
          <div className="sk sk-line" style={{ width: '88%', height: 12, marginBottom: 22 }} />
          <div className="sk sk-line" style={{ width: '24%', height: 11, marginBottom: 8 }} />
          <div className="sk" style={{ width: '100%', height: 40, borderRadius: 10, marginBottom: 18 }} />
          <div className="sk sk-line" style={{ width: '28%', height: 11, marginBottom: 8 }} />
          <div className="sk" style={{ width: '100%', height: 40, borderRadius: 10, marginBottom: 22 }} />
          <div className="sk" style={{ width: '100%', height: 46, borderRadius: 12 }} />
        </div>
        <div className="info-card">
          <div className="sk sk-line" style={{ width: '40%', height: 16, marginBottom: 18 }} />
          {[82, 68, 74, 58].map((width, index) => (
            <div key={index} style={{ display: 'flex', gap: 12, marginBottom: 14 }}>
              <div className="sk" style={{ width: 62, height: 12 }} />
              <div className="sk sk-line" style={{ width: `${width - 30}%`, height: 12 }} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
