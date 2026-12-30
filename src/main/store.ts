import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { app } from 'electron'
import type { AppSettings, DownloadTask, ThemeMode } from '../shared/types'
import { isKnownPlatform } from '../shared/platforms'
import { isMarketplaceSource, normalizeSource } from '../shared/sources'

interface PersistedData {
  version: 1
  settings?: Partial<AppSettings>
  history?: DownloadTask[]
}

const THEMES: ThemeMode[] = ['system', 'dark', 'light']
const MAX_HISTORY = 200

function expandHome(input: string): string {
  if (input === '~') return os.homedir()
  if (input.startsWith('~/') || input.startsWith('~\\')) {
    return path.join(os.homedir(), input.slice(2))
  }
  return input
}

function defaultDownloadDir(): string {
  return path.join(app.getPath('downloads'), 'VSIX Harbor')
}

export class Store {
  private readonly filePath: string
  private data: PersistedData
  private settings: AppSettings

  constructor() {
    const userDataDir = app.getPath('userData')
    fs.mkdirSync(userDataDir, { recursive: true })
    this.filePath = path.join(userDataDir, 'state.json')
    this.data = this.read()
    this.settings = this.resolveSettings(this.data.settings)
  }

  getSettings(): AppSettings {
    return { ...this.settings }
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    if (!patch || typeof patch !== 'object') {
      throw new Error('无效的设置项')
    }
    const next: AppSettings = { ...this.settings }

    if (patch.source !== undefined) {
      if (!isMarketplaceSource(patch.source)) throw new Error('无效的扩展源设置')
      next.source = patch.source
    }

    if (patch.theme !== undefined) {
      if (!THEMES.includes(patch.theme)) throw new Error('无效的主题设置')
      next.theme = patch.theme
    }

    if (patch.concurrency !== undefined) {
      const value = Number(patch.concurrency)
      if (!Number.isFinite(value)) throw new Error('无效的并发下载数量')
      next.concurrency = Math.min(6, Math.max(1, Math.round(value)))
    }

    if (patch.defaultPlatform !== undefined) {
      const value = String(patch.defaultPlatform)
      if (value !== 'auto' && !isKnownPlatform(value)) throw new Error('无效的目标平台')
      next.defaultPlatform = value
    }

    if (patch.downloadDir !== undefined) {
      const raw = String(patch.downloadDir).trim()
      if (!raw) throw new Error('下载目录不能为空')
      const resolved = path.resolve(expandHome(raw))
      try {
        fs.mkdirSync(resolved, { recursive: true })
        fs.accessSync(resolved, fs.constants.W_OK)
        if (!fs.statSync(resolved).isDirectory()) throw new Error('不是目录')
      } catch {
        throw new Error('无法使用该目录，请检查路径是否存在以及是否有写入权限')
      }
      next.downloadDir = resolved
    }

    this.settings = next
    this.data = { ...this.data, version: 1, settings: next }
    this.persist()
    return { ...next }
  }

  getHistory(): DownloadTask[] {
    const history = Array.isArray(this.data.history) ? this.data.history : []
    return history
      .filter((task) => this.isValidTask(task) && task.status === 'completed')
      .map((task) => ({ ...task, source: normalizeSource(task.source) }))
  }

  addHistory(task: DownloadTask): void {
    const clean = { ...task }
    const existing = this.getHistory().filter((item) => item.id !== clean.id)
    this.data = { ...this.data, version: 1, history: [clean, ...existing].slice(0, MAX_HISTORY) }
    this.persist()
  }

  removeHistory(id: string): void {
    const existing = this.getHistory().filter((item) => item.id !== id)
    this.data = { ...this.data, version: 1, history: existing }
    this.persist()
  }

  clearHistory(): void {
    this.data = { ...this.data, version: 1, history: [] }
    this.persist()
  }

  private resolveSettings(partial: Partial<AppSettings> | undefined): AppSettings {
    const source = isMarketplaceSource(partial?.source) ? partial.source : 'marketplace'
    const downloadDir =
      typeof partial?.downloadDir === 'string' && partial.downloadDir.trim()
        ? path.resolve(expandHome(partial.downloadDir.trim()))
        : defaultDownloadDir()
    const rawConcurrency = Number(partial?.concurrency)
    const concurrency = Number.isFinite(rawConcurrency)
      ? Math.min(6, Math.max(1, Math.round(rawConcurrency)))
      : 2
    const rawPlatform = partial?.defaultPlatform
    const defaultPlatform =
      typeof rawPlatform === 'string' && (rawPlatform === 'auto' || isKnownPlatform(rawPlatform))
        ? rawPlatform
        : 'auto'
    const theme: ThemeMode = partial?.theme && THEMES.includes(partial.theme) ? partial.theme : 'system'
    return { source, downloadDir, concurrency, defaultPlatform, theme }
  }

  private isValidTask(task: unknown): task is DownloadTask {
    if (!task || typeof task !== 'object') return false
    const candidate = task as Partial<DownloadTask>
    return (
      typeof candidate.id === 'string' &&
      typeof candidate.extensionId === 'string' &&
      typeof candidate.version === 'string' &&
      typeof candidate.targetPlatform === 'string' &&
      typeof candidate.fileName === 'string' &&
      typeof candidate.destPath === 'string' &&
      typeof candidate.status === 'string'
    )
  }

  private read(): PersistedData {
    try {
      if (!fs.existsSync(this.filePath)) return { version: 1 }
      const raw = fs.readFileSync(this.filePath, 'utf8')
      const parsed = JSON.parse(raw) as Partial<PersistedData>
      if (!parsed || typeof parsed !== 'object') return { version: 1 }
      return {
        version: 1,
        settings: parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : undefined,
        history: Array.isArray(parsed.history) ? parsed.history : []
      }
    } catch (error) {
      console.error('[store] Failed to read state file, falling back to defaults:', error)
      return { version: 1 }
    }
  }

  private persist(): void {
    const payload = JSON.stringify(this.data, null, 2)
    const tmpPath = `${this.filePath}.tmp`
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true })
      fs.writeFileSync(tmpPath, payload, 'utf8')
      fs.renameSync(tmpPath, this.filePath)
    } catch (error) {
      try {
        fs.writeFileSync(this.filePath, payload, 'utf8')
      } catch (fallbackError) {
        console.error('[store] Failed to persist state:', fallbackError)
      }
      if (fs.existsSync(tmpPath)) {
        try {
          fs.rmSync(tmpPath, { force: true })
        } catch {
          // ignore cleanup errors
        }
      }
      console.error('[store] Atomic write failed, used fallback:', error)
    }
  }
}
