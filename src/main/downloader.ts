import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { net } from 'electron'
import type { DownloadTask, EnqueueRequest, EnqueueResult } from '../shared/types'
import { buildVsixFileName } from '../shared/format'
import { normalizePlatformId, UNIVERSAL_PLATFORM } from '../shared/platforms'
import { normalizeSource } from '../shared/sources'
import { isValidExtensionId, normalizeExtensionId } from '../shared/target'
import { ExtensionRegistry } from './registry'
import { Store } from './store'

interface InternalTask extends DownloadTask {
  vsixUrl?: string
}

interface ActiveDownload {
  controller: AbortController
  token: number
}

interface Destination {
  fileName: string
  destPath: string
}

const EMIT_INTERVAL_MS = 120
const USER_AGENT = 'VSIX-Harbor/1.0.0 (Desktop; Electron)'

class DownloadCancelledError extends Error {
  constructor() {
    super('下载已取消')
    this.name = 'DownloadCancelledError'
  }
}

function destKey(destPath: string): string {
  return path.resolve(destPath).toLowerCase()
}

function makeUniqueDestination(dir: string, fileName: string, reserved: Set<string>): Destination {
  const ext = path.extname(fileName) || '.vsix'
  const base = fileName.slice(0, fileName.length - ext.length)
  let candidate = fileName
  let index = 1
  for (let attempt = 0; attempt < 2000; attempt += 1) {
    const destPath = path.join(dir, candidate)
    const exists = fs.existsSync(destPath) || reserved.has(destKey(destPath))
    if (!exists) return { fileName: candidate, destPath }
    candidate = `${base} (${index})${ext}`
    index += 1
  }
  const stamp = Date.now()
  candidate = `${base} (${stamp})${ext}`
  return { fileName: candidate, destPath: path.join(dir, candidate) }
}

function looksLikeNetworkError(message: string): boolean {
  return /net::|ERR_|Failed to fetch|fetch failed|ECONN|ENOTFOUND|ETIMEDOUT|ECONNRESET|EPIPE|socket|network|BodyStreamBuffer|stream closed/i.test(
    message
  )
}

function describeDownloadError(error: unknown): string {
  const candidate = error as { code?: string; name?: string; message?: string } | null
  const code = candidate?.code
  if (code === 'ENOSPC') return '磁盘空间不足，无法保存安装包'
  if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') {
    return '没有写入下载目录的权限，请在设置中更换保存位置'
  }
  if (code === 'ENOENT') return '保存目录不存在或已被移动，请重试或在设置中更换目录'
  if (code === 'EISDIR') return '目标路径不是有效的文件'
  if (candidate?.name === 'AbortError') return '下载连接中断，请重试'
  const message = candidate?.message?.trim() ?? ''
  if (!message) return '下载失败，请稍后重试'
  if (looksLikeNetworkError(message)) return '网络连接中断，请检查网络后重试'
  return message
}

export class DownloadManager {
  private tasks: InternalTask[] = []
  private readonly active = new Map<string, ActiveDownload>()
  private readonly running = new Map<string, Promise<void>>()
  private emitTimer: NodeJS.Timeout | null = null
  private tokenSeq = 0
  private readonly updateListener: (tasks: DownloadTask[]) => void

  constructor(
    private readonly store: Store,
    private readonly registry: ExtensionRegistry,
    updateListener: (tasks: DownloadTask[]) => void
  ) {
    this.updateListener = updateListener
    this.tasks = this.store.getHistory().map((task) => ({
      ...task,
      source: normalizeSource(task.source),
      status: 'completed',
      speed: 0,
      error: undefined
    }))
  }

  list(): DownloadTask[] {
    return this.tasks.map((task) => this.snapshot(task))
  }

  get(id: string): DownloadTask | undefined {
    const task = this.tasks.find((item) => item.id === id)
    return task ? this.snapshot(task) : undefined
  }

  refreshQueue(): void {
    this.pump()
  }

  relocateQueued(downloadDir: string): void {
    let changed = false
    for (const task of this.tasks) {
      if (task.status !== 'queued') continue
      const destination = makeUniqueDestination(downloadDir, task.fileName, this.reservedPaths(task.id))
      if (destination.destPath !== task.destPath) {
        task.fileName = destination.fileName
        task.destPath = destination.destPath
        changed = true
      }
    }
    if (changed) this.emitNow()
  }

  async enqueue(request: EnqueueRequest): Promise<EnqueueResult> {
    try {
      const rawId = typeof request?.extensionId === 'string' ? request.extensionId.trim() : ''
      const version = typeof request?.version === 'string' ? request.version.trim() : ''
      const targetPlatform = normalizePlatformId(request?.targetPlatform)
      const source = normalizeSource(request?.source)
      if (!isValidExtensionId(rawId) || !version) {
        return { ok: false, error: '下载参数不完整，请重新选择版本后重试' }
      }
      const extensionKey = normalizeExtensionId(rawId)

      const duplicate = this.tasks.find(
        (task) =>
          (task.status === 'queued' || task.status === 'downloading') &&
          normalizeSource(task.source) === source &&
          normalizeExtensionId(task.extensionId) === extensionKey &&
          task.version === version &&
          task.targetPlatform === targetPlatform
      )
      if (duplicate) {
        return { ok: false, error: '该版本已在下载队列中，请稍候' }
      }

      const detail = await this.registry.getExtension({ extensionId: rawId, source })
      const variant = detail.versions.find(
        (item) => item.version === version && item.targetPlatform === targetPlatform
      )
      if (!variant) {
        return { ok: false, error: '未找到所选的版本或目标平台，请刷新页面后重试' }
      }
      if (!variant.vsixUrl || !/^https?:\/\//i.test(variant.vsixUrl)) {
        return { ok: false, error: '该版本暂未提供可下载的 VSIX 安装包' }
      }

      const settings = this.store.getSettings()
      try {
        await fsp.mkdir(settings.downloadDir, { recursive: true })
        await fsp.access(settings.downloadDir, fs.constants.W_OK)
      } catch {
        return { ok: false, error: '下载目录不可写，请在设置中更换保存位置' }
      }

      const baseFileName = buildVsixFileName(
        detail.publisher,
        detail.name,
        variant.version,
        variant.targetPlatform
      )
      const destination = makeUniqueDestination(
        settings.downloadDir,
        baseFileName,
        this.reservedPaths()
      )

      const task: InternalTask = {
        id: randomUUID(),
        source: normalizeSource(detail.source),
        extensionId: detail.id,
        displayName: detail.displayName,
        publisherDisplayName: detail.publisherDisplayName,
        iconUrl: detail.iconUrl,
        version: variant.version,
        targetPlatform: variant.targetPlatform || UNIVERSAL_PLATFORM,
        fileName: destination.fileName,
        destPath: destination.destPath,
        status: 'queued',
        received: 0,
        total: 0,
        speed: 0,
        createdAt: Date.now(),
        vsixUrl: variant.vsixUrl
      }
      this.tasks.unshift(task)
      this.emitNow()
      this.pump()
      return { ok: true, task: this.snapshot(task) }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : '加入下载队列失败，请稍后重试'
      }
    }
  }

  async cancel(id: string): Promise<void> {
    const task = this.tasks.find((item) => item.id === id)
    if (!task) return
    if (task.status === 'queued') {
      task.status = 'cancelled'
      task.speed = 0
      task.finishedAt = Date.now()
      this.emitNow()
      return
    }
    if (task.status === 'downloading') {
      task.status = 'cancelled'
      task.speed = 0
      task.finishedAt = Date.now()
      this.emitNow()
      this.active.get(task.id)?.controller.abort()
    }
  }

  async retry(id: string): Promise<EnqueueResult> {
    const pending = this.running.get(id)
    if (pending) {
      await pending.catch(() => undefined)
    }
    const task = this.tasks.find((item) => item.id === id)
    if (!task) return { ok: false, error: '下载任务不存在' }
    if (task.status !== 'error' && task.status !== 'cancelled') {
      return { ok: false, error: '当前任务状态无法重试' }
    }
    if (!task.vsixUrl) {
      return { ok: false, error: '缺少下载地址，请回到扩展详情重新下载' }
    }
    task.status = 'queued'
    task.received = 0
    task.total = 0
    task.speed = 0
    task.error = undefined
    task.startedAt = undefined
    task.finishedAt = undefined
    this.emitNow()
    this.pump()
    return { ok: true, task: this.snapshot(task) }
  }

  async remove(id: string): Promise<void> {
    const task = this.tasks.find((item) => item.id === id)
    if (!task) return
    if (task.status === 'downloading' || task.status === 'queued') {
      throw new Error('请先取消正在进行的下载任务')
    }
    if (task.status === 'completed') {
      this.store.removeHistory(id)
    }
    this.tasks = this.tasks.filter((item) => item.id !== id)
    this.emitNow()
  }

  async clearHistory(): Promise<void> {
    this.store.clearHistory()
    this.tasks = this.tasks.filter((task) => task.status !== 'completed')
    this.emitNow()
  }

  shutdown(): void {
    if (this.emitTimer) {
      clearTimeout(this.emitTimer)
      this.emitTimer = null
    }
    for (const active of this.active.values()) {
      active.controller.abort()
    }
  }

  private snapshot(task: InternalTask): DownloadTask {
    const { vsixUrl: _vsixUrl, ...rest } = task
    return { ...rest }
  }

  private reservedPaths(excludeTaskId?: string): Set<string> {
    const reserved = new Set<string>()
    for (const task of this.tasks) {
      if (task.id === excludeTaskId) continue
      if (task.status === 'queued' || task.status === 'downloading') {
        reserved.add(destKey(task.destPath))
      }
    }
    return reserved
  }

  private emitNow(): void {
    if (this.emitTimer) {
      clearTimeout(this.emitTimer)
      this.emitTimer = null
    }
    this.updateListener(this.list())
  }

  private scheduleEmit(): void {
    if (this.emitTimer) return
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null
      this.updateListener(this.list())
    }, EMIT_INTERVAL_MS)
  }

  private pump(): void {
    const { concurrency } = this.store.getSettings()
    const queued = this.tasks
      .filter((task) => task.status === 'queued')
      .sort((a, b) => a.createdAt - b.createdAt)
    for (const task of queued) {
      if (this.active.size >= concurrency) break
      this.begin(task)
    }
  }

  private begin(task: InternalTask): void {
    const controller = new AbortController()
    const token = ++this.tokenSeq
    this.active.set(task.id, { controller, token })
    task.status = 'downloading'
    task.startedAt = Date.now()
    task.finishedAt = undefined
    task.received = 0
    task.total = 0
    task.speed = 0
    task.error = undefined
    this.emitNow()

    const promise = this.runDownload(task, controller, token).catch((error) => {
      console.error('[download] Unexpected runner failure:', error)
    })
    this.running.set(task.id, promise)
    void promise.finally(() => {
      if (this.running.get(task.id) === promise) this.running.delete(task.id)
    })
  }

  private async runDownload(
    task: InternalTask,
    controller: AbortController,
    token: number
  ): Promise<void> {
    let handle: fsp.FileHandle | null = null
    let partPath = `${task.destPath}.part`
    try {
      if (!task.vsixUrl) throw new Error('缺少下载地址')
      const dir = path.dirname(task.destPath)
      await fsp.mkdir(dir, { recursive: true })

      const initialDest = makeUniqueDestination(dir, task.fileName, this.reservedPaths(task.id))
      task.fileName = initialDest.fileName
      task.destPath = initialDest.destPath
      partPath = `${task.destPath}.part`
      await fsp.rm(partPath, { force: true }).catch(() => undefined)

      let response: Response
      try {
        response = await net.fetch(task.vsixUrl, {
          method: 'GET',
          headers: { Accept: '*/*', 'User-Agent': USER_AGENT },
          signal: controller.signal
        })
      } catch (error) {
        if (controller.signal.aborted) throw new DownloadCancelledError()
        throw error
      }

      if (!response.ok) {
        if (response.status === 404) {
          throw new Error('下载地址已失效（HTTP 404），请重新下载')
        }
        if (response.status === 429) {
          throw new Error('下载请求过于频繁（HTTP 429），请稍后重试')
        }
        throw new Error(`下载失败：服务器返回 HTTP ${response.status}`)
      }
      if (!response.body) {
        throw new Error('下载失败：服务器未返回文件内容')
      }
      const contentType = (response.headers.get('content-type') ?? '').toLowerCase()
      if (contentType.includes('text/html') || contentType.includes('application/json')) {
        throw new Error('服务器返回了意外的内容，请稍后重试')
      }
      const contentEncoding = (response.headers.get('content-encoding') ?? '').trim().toLowerCase()
      const contentLength = Number(response.headers.get('content-length') ?? Number.NaN)
      const total = Number.isFinite(contentLength) && contentLength > 0 ? Math.round(contentLength) : 0
      task.total = total

      handle = await fsp.open(partPath, 'w')
      const reader = response.body.getReader()
      const startedAt = Date.now()
      let lastSampleTime = startedAt
      let lastSampleBytes = 0
      let received = 0

      try {
        for (;;) {
          if (controller.signal.aborted) throw new DownloadCancelledError()
          const { done, value } = await reader.read()
          if (done) break
          if (!value || value.byteLength === 0) continue
          if (controller.signal.aborted) throw new DownloadCancelledError()
          const chunk = Buffer.from(value.buffer, value.byteOffset, value.byteLength)
          let offset = 0
          while (offset < chunk.length) {
            const { bytesWritten } = await handle.write(chunk, offset, chunk.length - offset)
            if (bytesWritten <= 0) throw new Error('写入下载文件失败')
            offset += bytesWritten
          }
          received += chunk.length
          task.received = received
          const now = Date.now()
          const elapsed = now - lastSampleTime
          if (elapsed >= 250) {
            const instant = ((received - lastSampleBytes) * 1000) / Math.max(1, elapsed)
            task.speed = task.speed > 0 ? task.speed * 0.35 + instant * 0.65 : instant
            lastSampleTime = now
            lastSampleBytes = received
            this.scheduleEmit()
          }
        }
      } finally {
        try {
          reader.releaseLock()
        } catch {
          // ignore stream lock cleanup errors
        }
      }

      await handle.close()
      handle = null

      if (controller.signal.aborted || task.status !== 'downloading') {
        throw new DownloadCancelledError()
      }
      if (received === 0) {
        throw new Error('下载失败：未收到任何文件内容')
      }
      const encodingIdentity = contentEncoding === '' || contentEncoding === 'identity'
      if (total > 0 && encodingIdentity && received < total) {
        throw new Error('下载意外中断，文件不完整，请重试')
      }

      const finalDest = makeUniqueDestination(path.dirname(task.destPath), task.fileName, this.reservedPaths(task.id))
      await fsp.rename(partPath, finalDest.destPath)
      if (controller.signal.aborted || task.status !== 'downloading') {
        await fsp.rm(finalDest.destPath, { force: true }).catch(() => undefined)
        throw new DownloadCancelledError()
      }
      task.fileName = finalDest.fileName
      task.destPath = finalDest.destPath
      task.received = received
      task.total = total || received
      task.speed = 0
      task.error = undefined
      task.status = 'completed'
      task.finishedAt = Date.now()
      const completedSnapshot = this.snapshot(task)
      this.store.addHistory(completedSnapshot)
      this.scheduleEmit()
    } catch (error) {
      if (handle) {
        await handle.close().catch(() => undefined)
        handle = null
      }
      await fsp.rm(partPath, { force: true }).catch(() => undefined)
      if (task.status === 'cancelled' || error instanceof DownloadCancelledError || controller.signal.aborted) {
        if (task.status !== 'cancelled') {
          task.status = 'cancelled'
          task.finishedAt = Date.now()
        }
        task.speed = 0
      } else {
        task.status = 'error'
        task.error = describeDownloadError(error)
        task.speed = 0
        task.finishedAt = Date.now()
      }
    } finally {
      if (handle) {
        await handle.close().catch(() => undefined)
      }
      const current = this.active.get(task.id)
      if (current && current.token === token) {
        this.active.delete(task.id)
      }
      this.emitNow()
      this.pump()
    }
  }
}
