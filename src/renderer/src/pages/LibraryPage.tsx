import { useMemo, useState } from 'react'
import {
  Clock,
  ExternalLink,
  FileArchive,
  FolderDown,
  FolderOpen,
  RotateCw,
  Search,
  Trash2,
  X
} from 'lucide-react'
import type { DownloadTask } from '@shared/types'
import { platformLabel } from '@shared/platforms'
import { sourceShortLabel } from '@shared/sources'
import { formatBytes, formatDateTime } from '@shared/format'
import { ExtensionIcon } from '../components/ExtensionIcon'
import { EmptyState } from '../components/EmptyState'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { cx } from '../lib/ui'

interface LibraryPageProps {
  tasks: DownloadTask[]
  onShowInFolder: (id: string) => void | Promise<void>
  onOpenFile: (id: string) => void | Promise<void>
  onRedownload: (task: DownloadTask) => void | Promise<void>
  onRemove: (id: string) => void | Promise<void>
  onClearHistory: () => Promise<void>
  onGoDiscover: () => void
}

export function LibraryPage({
  tasks,
  onShowInFolder,
  onOpenFile,
  onRedownload,
  onRemove,
  onClearHistory,
  onGoDiscover
}: LibraryPageProps) {
  const [filter, setFilter] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [clearing, setClearing] = useState(false)

  const completed = useMemo(
    () =>
      tasks
        .filter((task) => task.status === 'completed')
        .sort((a, b) => (b.finishedAt ?? b.createdAt) - (a.finishedAt ?? a.createdAt)),
    [tasks]
  )

  const normalizedFilter = filter.trim().toLowerCase()
  const filtered = useMemo(() => {
    if (!normalizedFilter) return completed
    return completed.filter((task) =>
      [task.displayName, task.extensionId, task.fileName, task.version]
        .join(' ')
        .toLowerCase()
        .includes(normalizedFilter)
    )
  }, [completed, normalizedFilter])

  const handleClear = async (): Promise<void> => {
    setClearing(true)
    try {
      await onClearHistory()
      setConfirmOpen(false)
      setFilter('')
    } catch {
      // The app shell reports the failure through a toast and the dialog stays open.
    } finally {
      setClearing(false)
    }
  }

  return (
    <div className="page library-page">
      <div className="page-head">
        <div>
          <h1 className="page-title">下载记录</h1>
          <p className="page-subtitle">所有已完成下载的 VSIX 安装包，可直接定位文件或重新下载。</p>
        </div>
        {completed.length > 0 && (
          <button
            type="button"
            className="btn btn-ghost danger-ghost"
            onClick={() => setConfirmOpen(true)}
          >
            <Trash2 size={15} strokeWidth={1.9} />
            清空记录
          </button>
        )}
      </div>

      {completed.length === 0 ? (
        <EmptyState
          icon={FolderDown}
          title="还没有下载记录"
          description="下载完成的 VSIX 安装包会出现在这里，并保存在你设置的下载目录中，随时可以离线安装或拷贝给其他设备。"
          action={
            <button type="button" className="btn btn-primary" onClick={onGoDiscover}>
              去发现扩展
            </button>
          }
        />
      ) : (
        <>
          <div className="library-toolbar">
            <div className="library-count">
              已下载 <strong>{completed.length}</strong> 个 VSIX 安装包
            </div>
            {completed.length > 2 && (
              <div className="filter-input-wrap">
                <Search size={15} strokeWidth={1.9} />
                <input
                  type="text"
                  className="filter-input"
                  placeholder="筛选名称、标识或文件名"
                  aria-label="筛选下载记录"
                  value={filter}
                  spellCheck={false}
                  onChange={(event) => setFilter(event.target.value)}
                />
                {filter && (
                  <button
                    type="button"
                    className="filter-clear"
                    aria-label="清空筛选"
                    onClick={() => setFilter('')}
                  >
                    <X size={14} strokeWidth={2} />
                  </button>
                )}
              </div>
            )}
          </div>

          {filtered.length === 0 ? (
            <div className="mini-empty">
              <Search size={22} strokeWidth={1.7} />
              <span>没有匹配“{filter.trim()}”的下载记录</span>
              <button type="button" className="text-link" onClick={() => setFilter('')}>
                清空筛选
              </button>
            </div>
          ) : (
            <div className="library-list">
              {filtered.map((task) => (
                <article key={task.id} className="library-card">
                  <ExtensionIcon src={task.iconUrl} name={task.displayName} size={46} radius={12} />
                  <div className="lib-main">
                    <div className="lib-title-row">
                      <h3 className="lib-title" title={task.displayName}>
                        {task.displayName}
                      </h3>
                      <span className="status-pill completed">已完成</span>
                      <span className="chip version-chip">v{task.version}</span>
                      <span className="chip platform-chip">{platformLabel(task.targetPlatform)}</span>
                      <span className={cx('chip source-chip', task.source === 'openvsx' && 'openvsx')}>
                        {sourceShortLabel(task.source)}
                      </span>
                    </div>
                    <div className="lib-meta">
                      <span title={task.extensionId}>{task.extensionId}</span>
                    </div>
                    <div className="lib-file" title={task.destPath}>
                      <FileArchive size={13} strokeWidth={1.9} />
                      <span className="lib-file-name">{task.fileName}</span>
                      <span className="size">{formatBytes(task.total)}</span>
                    </div>
                  </div>
                  <div className="lib-side">
                    <div className="lib-time">
                      <Clock size={12} strokeWidth={1.9} />
                      {formatDateTime(task.finishedAt ?? task.createdAt)}
                    </div>
                    <div className="lib-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void onShowInFolder(task.id)}
                      >
                        <FolderOpen size={14} strokeWidth={1.9} />
                        在文件夹中显示
                      </button>
                      <button
                        type="button"
                        className="icon-btn bordered"
                        title="用默认应用打开"
                        aria-label="用默认应用打开 VSIX 文件"
                        onClick={() => void onOpenFile(task.id)}
                      >
                        <ExternalLink size={15} strokeWidth={1.9} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn bordered"
                        title="重新下载"
                        aria-label="重新下载该版本"
                        onClick={() => void onRedownload(task)}
                      >
                        <RotateCw size={15} strokeWidth={1.9} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn bordered danger-hover"
                        title="移除记录"
                        aria-label="移除下载记录"
                        onClick={() => void onRemove(task.id)}
                      >
                        <Trash2 size={15} strokeWidth={1.9} />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {confirmOpen && (
        <ConfirmDialog
          title="清空下载记录？"
          description={
            <>
              将移除全部 <strong>{completed.length}</strong> 条下载记录。这不会删除磁盘上已下载的
              VSIX 文件，你仍然可以在下载目录中找到它们。
            </>
          }
          confirmLabel="清空记录"
          cancelLabel="取消"
          busy={clearing}
          onCancel={() => {
            if (!clearing) setConfirmOpen(false)
          }}
          onConfirm={handleClear}
        />
      )}
    </div>
  )
}
