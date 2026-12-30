import { useEffect, useRef } from 'react'
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  Blocks,
  CheckCircle2,
  ChevronsDown,
  Clock,
  Download,
  Laptop,
  Layers,
  Loader2,
  PackageSearch,
  RefreshCw,
  Search,
  SearchX,
  Sparkles,
  Star,
  Store,
  WifiOff,
  X
} from 'lucide-react'
import type { ExtensionSummary, MarketplaceSource, SortKey } from '@shared/types'
import { platformLabel } from '@shared/platforms'
import { formatCompactNumber, formatExactNumber, formatRelativeTime } from '@shared/format'
import type { DiscoverController } from '../hooks/useDiscover'
import { categoryLabel, cx, QUICK_SEARCHES } from '../lib/ui'
import { ExtensionIcon } from '../components/ExtensionIcon'
import { EmptyState } from '../components/EmptyState'

interface DiscoverPageProps {
  discover: DiscoverController
  source: MarketplaceSource
  hostPlatform: string
  openingDirect: boolean
  onOpenDetail: (id: string) => void
  onSubmitSearch: () => void
  onOpenDirect: () => void
  onChangeSource: (source: MarketplaceSource) => void
}

const SORT_LABELS: Record<SortKey, string> = {
  relevance: '相关度',
  installs: '最多安装',
  updated: '最近更新'
}

const SOURCE_OPTIONS: Array<{
  value: MarketplaceSource
  label: string
  hint: string
  icon: typeof Store
}> = [
  {
    value: 'marketplace',
    label: 'VS Code Marketplace',
    hint: '微软官方市场 · 扩展与历史版本最全',
    icon: Store
  },
  {
    value: 'openvsx',
    label: 'Open VSX',
    hint: 'Eclipse 基金会开源市场 · 兼容 VS Code 扩展',
    icon: Blocks
  }
]

export function DiscoverPage({
  discover,
  source,
  hostPlatform,
  openingDirect,
  onOpenDetail,
  onSubmitSearch,
  onOpenDirect,
  onChangeSource
}: DiscoverPageProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const isMac = window.vsixHarbor.platform === 'darwin'

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const rawQuery = discover.query
  const isEmptyQuery = rawQuery.trim().length === 0
  const showingDirect = Boolean(discover.directTarget)
  const {
    items,
    total,
    status,
    error,
    loadMoreError,
    hasMore,
    submittedQuery,
    loadMore,
    retry,
    clearQuery,
    setQuery,
    setSort
  } = discover

  const sortOptions: Array<{ key: SortKey; label: string }> =
    isEmptyQuery && !showingDirect
      ? [
          { key: 'installs', label: '最受欢迎' },
          { key: 'updated', label: '最近更新' }
        ]
      : [
          { key: 'relevance', label: '相关度' },
          { key: 'installs', label: '最多安装' },
          { key: 'updated', label: '最近更新' }
        ]
  const activeSort: SortKey = isEmptyQuery
    ? discover.sort === 'updated'
      ? 'updated'
      : 'installs'
    : discover.sort

  let infoTitle = ''
  let infoSub = ''
  if (status === 'loading') {
    infoTitle = '正在搜索扩展…'
  } else if (isEmptyQuery) {
    infoTitle = activeSort === 'updated' ? '最近更新的扩展' : '热门扩展'
    infoSub = `共 ${formatExactNumber(total)} 个扩展`
  } else {
    infoTitle = `“${submittedQuery}” 的搜索结果`
    infoSub = `共 ${formatExactNumber(total)} 个扩展`
  }

  return (
    <div className="page discover-page">
      <div className="page-head">
        <div>
          <h1 className="page-title">发现扩展</h1>
          <p className="page-subtitle">
            在微软官方 Marketplace 与 Open VSX 之间自由切换，下载任意版本与目标平台的 VSIX 离线安装包
          </p>
        </div>
        <div className="host-chip" title="当前系统对应的目标平台">
          <Laptop size={15} strokeWidth={1.9} />
          <span className="host-chip-label">当前平台</span>
          <span className="host-chip-value">{platformLabel(hostPlatform)}</span>
        </div>
      </div>

      <div className="source-bar">
        <div className="source-bar-main">
          <span className="source-bar-label">
            <Layers size={13} strokeWidth={2} />
            扩展源
          </span>
          <div className="source-switch" role="tablist" aria-label="切换扩展源">
            {SOURCE_OPTIONS.map((option) => {
              const Icon = option.icon
              const active = source === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={cx('source-option', active && 'active', option.value === 'openvsx' && 'openvsx')}
                  onClick={() => onChangeSource(option.value)}
                >
                  <Icon size={15} strokeWidth={2} />
                  <span>{option.label}</span>
                </button>
              )
            })}
          </div>
        </div>
        <div className="source-bar-hint">
          {SOURCE_OPTIONS.find((option) => option.value === source)?.hint}
        </div>
      </div>

      <div className="search-wrap">
        <div className="search-box">
          <Search size={20} strokeWidth={1.9} className="search-icon" />
          <input
            ref={inputRef}
            className="search-input"
            type="text"
            value={rawQuery}
            placeholder="搜索扩展名称或功能，也可输入 publisher.extension 直达"
            aria-label="搜索扩展"
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                onSubmitSearch()
              } else if (event.key === 'Escape' && rawQuery) {
                event.preventDefault()
                clearQuery()
              }
            }}
          />
          {!showingDirect && status === 'loading' && rawQuery.trim().length > 0 && (
            <Loader2 size={17} className="spin search-spinner" aria-hidden="true" />
          )}
          {rawQuery && (
            <button
              type="button"
              className="icon-btn search-clear"
              aria-label="清空搜索"
              title="清空搜索"
              onClick={() => {
                clearQuery()
                inputRef.current?.focus()
              }}
            >
              <X size={17} strokeWidth={2} />
            </button>
          )}
          {!rawQuery && (
            <span className="search-kbd" aria-hidden="true">
              <kbd>{isMac ? '⌘' : 'Ctrl'}</kbd>
              <kbd>K</kbd>
            </span>
          )}
        </div>
      </div>

      {isEmptyQuery && !showingDirect && (
        <div className="quick-searches">
          <span className="quick-label">
            <Sparkles size={13} strokeWidth={1.9} />
            热门搜索
          </span>
          {QUICK_SEARCHES.map((term) => (
            <button
              key={term}
              type="button"
              className="quick-chip"
              onClick={() => {
                setQuery(term)
                inputRef.current?.focus()
              }}
            >
              {term}
            </button>
          ))}
        </div>
      )}

      {showingDirect ? (
        <div className="direct-card">
          <div className="direct-icon">
            <PackageSearch size={28} strokeWidth={1.7} />
          </div>
          <div className="direct-content">
            <div className="direct-kicker">直达扩展</div>
            <h3 className="direct-title">{discover.directTarget}</h3>
            <p className="direct-desc">
              按下 Enter 或点击右侧按钮，直接打开该扩展的详情页并选择版本与平台下载。
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-lg direct-btn"
            onClick={onOpenDirect}
            disabled={openingDirect}
          >
            {openingDirect ? (
              <Loader2 size={18} className="spin" />
            ) : (
              <ArrowRight size={18} strokeWidth={2} />
            )}
            {openingDirect ? '正在打开…' : '打开扩展详情'}
          </button>
        </div>
      ) : (
        <>
          <div className="results-bar">
            <div className="results-info">
              {status === 'loading' && !isEmptyQuery && <Loader2 size={15} className="spin" />}
              <span>{infoTitle}</span>
              {infoSub && <span className="sub">· {infoSub}</span>}
            </div>
            {(status === 'ready' || status === 'loading' || status === 'loading-more') && (
              <div className="segmented" role="group" aria-label="排序方式">
                {sortOptions.map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    className={cx(activeSort === option.key && 'active')}
                    aria-pressed={activeSort === option.key}
                    onClick={() => setSort(option.key)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {status === 'error' ? (
            <div className="empty-state error-state">
              <div className="empty-icon error">
                <WifiOff size={30} strokeWidth={1.7} />
              </div>
              <h3 className="empty-title">无法加载扩展</h3>
              <p className="empty-desc">{error || '网络请求失败，请检查网络连接后重试。'}</p>
              <div className="empty-action">
                <button type="button" className="btn btn-primary" onClick={retry}>
                  <RefreshCw size={15} strokeWidth={2} />
                  重新加载
                </button>
              </div>
            </div>
          ) : status === 'loading' ? (
            <div className="ext-grid" aria-busy="true" aria-label="正在加载">
              {Array.from({ length: 6 }).map((_, index) => (
                <SkeletonCard key={index} />
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="没有找到匹配的扩展"
              description={
                isEmptyQuery
                  ? '暂时没有可显示的扩展，请稍后重试或更换排序方式。'
                  : '换个关键词试试，或直接输入完整的扩展标识（如 ms-python.python）直达详情页。'
              }
              action={
                isEmptyQuery ? (
                  <button type="button" className="btn btn-primary" onClick={retry}>
                    <RefreshCw size={15} strokeWidth={2} />
                    刷新
                  </button>
                ) : (
                  <button type="button" className="btn btn-secondary" onClick={clearQuery}>
                    清空搜索
                  </button>
                )
              }
            />
          ) : (
            <>
              <div className="ext-grid">
                {items.map((extension) => (
                  <ExtensionCard
                    key={extension.id}
                    extension={extension}
                    onOpen={() => onOpenDetail(extension.id)}
                  />
                ))}
              </div>

              {(status === 'ready' || status === 'loading-more') && (
                <div className="load-more">
                  {loadMoreError && status === 'ready' && (
                    <div className="load-more-error">
                      <AlertCircle size={15} strokeWidth={2} />
                      <span>加载更多失败：{loadMoreError}</span>
                      <button type="button" onClick={loadMore}>
                        重试
                      </button>
                    </div>
                  )}
                  {hasMore ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-lg load-more-btn"
                      onClick={loadMore}
                      disabled={status === 'loading-more'}
                    >
                      {status === 'loading-more' ? (
                        <Loader2 size={17} className="spin" />
                      ) : (
                        <ChevronsDown size={17} strokeWidth={2} />
                      )}
                      {status === 'loading-more' ? '正在加载…' : '加载更多扩展'}
                    </button>
                  ) : (
                    <div className="end-note">
                      <CheckCircle2 size={15} strokeWidth={1.9} />
                      已显示全部 {formatExactNumber(total)} 个扩展
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}

function ExtensionCard({ extension, onOpen }: { extension: ExtensionSummary; onOpen: () => void }) {
  const primaryCategory = extension.categories[0]
  return (
    <article
      className="ext-card"
      role="button"
      tabIndex={0}
      aria-label={`查看 ${extension.displayName} 的详情`}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onOpen()
        }
      }}
    >
      <div className="ext-card-head">
        <ExtensionIcon src={extension.iconUrl} name={extension.displayName} size={52} radius={13} />
        <div className="ext-card-title">
          <h3 title={extension.displayName}>{extension.displayName}</h3>
          <div className="publisher-line">
            <span className="publisher-name" title={extension.publisher}>
              {extension.publisherDisplayName}
            </span>
            {extension.publisherVerified && (
              <BadgeCheck
                size={15}
                strokeWidth={2}
                className="verified"
                aria-label="已验证发布者"
              />
            )}
            {primaryCategory && <span className="cat-pill">{categoryLabel(primaryCategory)}</span>}
          </div>
        </div>
      </div>

      <p className="ext-card-desc">{extension.shortDescription || '该扩展暂无简介。'}</p>

      <div className="ext-card-foot">
        <span className="stat" title={`${formatExactNumber(extension.installs)} 次安装`}>
          <Download size={14} strokeWidth={2} />
          {formatCompactNumber(extension.installs)}
        </span>
        {extension.rating > 0 ? (
          <span
            className="stat"
            title={`${extension.rating.toFixed(2)} 分 · ${formatExactNumber(extension.ratingCount)} 个评分`}
          >
            <Star size={14} strokeWidth={2} className="star" />
            {extension.rating.toFixed(1)}
          </span>
        ) : (
          <span className="stat muted">暂无评分</span>
        )}
        <span className="stat updated" title={`最近更新于 ${extension.lastUpdated}`}>
          <Clock size={13} strokeWidth={2} />
          {formatRelativeTime(extension.lastUpdated)}
        </span>
      </div>
    </article>
  )
}

function SkeletonCard() {
  return (
    <div className="ext-card skeleton-card" aria-hidden="true">
      <div className="ext-card-head">
        <div className="sk sk-avatar" />
        <div className="ext-card-title">
          <div className="sk sk-line" style={{ width: '58%', height: 15 }} />
          <div style={{ display: 'flex', alignItems: 'center', marginTop: 9 }}>
            <div className="sk sk-line" style={{ width: '34%', height: 11 }} />
            <div className="sk" style={{ width: 46, height: 20, borderRadius: 999, marginLeft: 'auto' }} />
          </div>
        </div>
      </div>
      <div className="sk sk-line" style={{ width: '96%', height: 11, marginBottom: 8 }} />
      <div className="sk sk-line" style={{ width: '72%', height: 11, marginBottom: 20 }} />
      <div className="ext-card-foot">
        <div className="sk sk-line" style={{ width: 58, height: 11 }} />
        <div className="sk sk-line" style={{ width: 40, height: 11 }} />
        <div className="sk sk-line" style={{ width: 56, height: 11, marginLeft: 'auto' }} />
      </div>
    </div>
  )
}
