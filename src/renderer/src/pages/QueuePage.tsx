import {
  AlertCircle,
  Download,
  Loader2,
  RotateCw,
  Trash2,
  X
} from 'lucide-react'
import type { DownloadStatus, DownloadTask } from '@shared/types'
import { platformLabel } from '@shared/platforms'
import { sourceShortLabel } from '@shared/sources'
import { formatBytes, formatEta, formatSpeed } from '@shared/format'
import { ExtensionIcon } from '../components/ExtensionIcon'
import { EmptyState } from '../components/EmptyState'
import { cx } from '../lib/ui'

interface QueuePageProps {
  tasks: DownloadTask[]
  onCancel: (id: string) => void | Promise<void>
  onRetry: (id: string) => void | Promise<void>
  onRemove: (id: string) => void | Promise<void>
  onGoDiscover: () => void
}

const STATUS_LABEL: Record<DownloadStatus, string> = {
  queued: '等待中',
  downloading: '下载中',
  completed: '已完成',
  error: '下载失败',
  cancelled: '已取消'
}

const STATUS_PRIORITY: Record<DownloadStatus, number> = {
  downloading: 0,
  queued: 1,
  error: 2,
  cancelled: 3,
  completed: 4
}

export function QueuePage({ tasks, onCancel, onRetry, onRemove, onGoDiscover }: QueuePageProps) {
  const queue = tasks
    .filter((task) => task.status !== 'completed')
    .sort((a, b) => {
      const priority = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status]
      if (priority !== 0) return priority
      if (a.status === 'queued' && b.status === 'queued') return a.createdAt - b.createdAt
      return b.createdAt - a.createdAt
    })

  const downloading = queue.filter((task) => task.status === 'downloading').length
  const queued = queue.filter((task) => task.status === 'queued').length
  const failed = queue.filter((task) => task.status === 'error').length
  const cancelled = queue.filter((task) => task.status === 'cancelled').length
  const active = downloading + queued

  const handleCancelAll = (): void => {
    for (const task of queue) {
      if (task.status === 'downloading' || task.status === 'queued') {
        void onCancel(task.id)
      }
    }
  }

  return (
    <div className="page queue-page">
      <div className="page-head">
        <div>
          <h1 className="page-title">下载队列</h1>
          <p className="page-subtitle">查看实时下载进度，随时取消或重试任务。完成后的文件会自动移入下载记录。</p>
        </div>
        {active > 0 && (
          <button type="button" className="btn btn-secondary" onClick={handleCancelAll}>
            <X size={15} strokeWidth={2} />
            取消全部
          </button>
        )}
      </div>

      {queue.length === 0 ? (
        <EmptyState
          icon={Download}
          title="下载队列是空的"
          description="在“发现扩展”中选择喜欢的扩展，挑选版本与目标平台后点击“下载 VSIX”，任务就会出现在这里。"
          action={
            <button type="button" className="btn btn-primary" onClick={onGoDiscover}>
              去发现扩展
            </button>
          }
        />
      ) : (
        <>
          <div className="queue-summary">
            {downloading > 0 && (
              <span className="summary-pill accent">
                <Loader2 size={13} className="spin" strokeWidth={2} />
                正在下载 {downloading}
              </span>
            )}
            {queued > 0 && <span className="summary-pill">等待中 {queued}</span>}
            {failed > 0 && (
              <span className="summary-pill danger">
                <AlertCircle size={13} strokeWidth={2} />
                失败 {failed}
              </span>
            )}
            {cancelled > 0 && <span className="summary-pill">已取消 {cancelled}</span>}
          </div>

          <div className="task-list">
            {queue.map((task) => (
              <QueueTaskCard
                key={task.id}
                task={task}
                onCancel={onCancel}
                onRetry={onRetry}
                onRemove={onRemove}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function QueueTaskCard({
  task,
  onCancel,
  onRetry,
  onRemove
}: {
  task: DownloadTask
  onCancel: (id: string) => void | Promise<void>
  onRetry: (id: string) => void | Promise<void>
  onRemove: (id: string) => void | Promise<void>
}) {
  const isActive = task.status === 'downloading' || task.status === 'queued'
  const isFailed = task.status === 'error' || task.status === 'cancelled'
  const percent =
    task.total > 0 ? Math.min(100, Math.round((task.received / task.total) * 100)) : null
  const etaSeconds =
    task.status === 'downloading' && task.total > 0 && task.speed > 0
      ? (task.total - task.received) / task.speed
      : null

  return (
    <div className={cx('task-card', task.status)}>
      <ExtensionIcon src={task.iconUrl} name={task.displayName} size={48} radius={13} />

      <div className="task-main">
        <div className="task-top">
          <h3 className="task-name" title={task.displayName}>
            {task.displayName}
          </h3>
          <span className={cx('status-pill', task.status)}>{STATUS_LABEL[task.status]}</span>
          <span className="chip version-chip">v{task.version}</span>
          <span className="chip platform-chip">{platformLabel(task.targetPlatform)}</span>
          <span className={cx('chip source-chip', task.source === 'openvsx' && 'openvsx')}>
            {sourceShortLabel(task.source)}
          </span>
        </div>

        <div className="task-sub">
          <span>{task.extensionId}</span>
          <span className="sep">·</span>
          <span className="task-file" title={task.destPath}>
            {task.fileName}
          </span>
        </div>

        {isActive && (
          <div className="task-progress">
            <div className="progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent ?? undefined}>
              <div
                className={cx(
                  'progress-fill',
                  task.status === 'queued' && 'queued',
                  task.status === 'downloading' && percent === null && 'indeterminate'
                )}
                style={
                  task.status === 'downloading' && percent !== null
                    ? { width: `${Math.max(2, percent)}%` }
                    : undefined
                }
              />
            </div>
            <div className="task-progress-meta">
              <span>
                {task.status === 'queued'
                  ? '等待下载，前面的任务完成后会自动开始'
                  : percent !== null
                    ? `${formatBytes(task.received)} / ${formatBytes(task.total)} · ${percent}%`
                    : `${formatBytes(task.received)} · 正在接收数据`}
              </span>
              <span className="progress-right">
                {task.status === 'downloading' && task.speed > 0 && (
                  <span className="speed">{formatSpeed(task.speed)}</span>
                )}
                {task.status === 'downloading' && etaSeconds !== null && task.speed > 0 && (
                  <span>剩余约 {formatEta(etaSeconds)}</span>
                )}
              </span>
            </div>
          </div>
        )}

        {task.status === 'error' && (
          <div className="task-error">
            <AlertCircle size={15} strokeWidth={2} />
            <span>{task.error || '下载失败，请重试'}</span>
          </div>
        )}

        {task.status === 'cancelled' && (
          <div className="task-cancelled">
            <X size={14} strokeWidth={2} />
            <span>已取消下载，可以重试或移除该任务。</span>
          </div>
        )}
      </div>

      <div className="task-actions">
        {isActive && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void onCancel(task.id)}
          >
            <X size={14} strokeWidth={2} />
            取消
          </button>
        )}
        {isFailed && (
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={() => void onRetry(task.id)}
          >
            <RotateCw size={14} strokeWidth={2} />
            重试
          </button>
        )}
        {isFailed && (
          <button
            type="button"
            className="icon-btn danger-hover"
            title="移除任务"
            aria-label="移除任务"
            onClick={() => void onRemove(task.id)}
          >
            <Trash2 size={16} strokeWidth={1.9} />
          </button>
        )}
      </div>
    </div>
  )
}
