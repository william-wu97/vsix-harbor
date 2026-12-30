import { normalizePlatformId, UNIVERSAL_PLATFORM } from './platforms'

const compactFormatter = new Intl.NumberFormat('zh-CN', {
  notation: 'compact',
  maximumFractionDigits: 1
})

const exactFormatter = new Intl.NumberFormat('zh-CN')

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0'
  return compactFormatter.format(value)
}

export function formatExactNumber(value: number): string {
  if (!Number.isFinite(value)) return '0'
  return exactFormatter.format(Math.round(value))
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const exponent = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  const amount = bytes / 1024 ** exponent
  const digits = exponent === 0 ? 0 : amount >= 100 ? 0 : 1
  return `${amount.toFixed(digits)} ${units[exponent]}`
}

export function formatSpeed(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '0 B/s'
  return `${formatBytes(bytesPerSecond)}/s`
}

export function formatEta(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return ''
  if (seconds < 60) return `${Math.max(1, Math.ceil(seconds))} 秒`
  const totalMinutes = Math.floor(seconds / 60)
  const restSeconds = Math.round(seconds % 60)
  if (totalMinutes < 60) {
    return restSeconds > 0 ? `${totalMinutes} 分 ${restSeconds} 秒` : `${totalMinutes} 分钟`
  }
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return minutes > 0 ? `${hours} 小时 ${minutes} 分` : `${hours} 小时`
}

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value)
}

export function formatDate(input: string | number | Date): string {
  const date = input instanceof Date ? input : new Date(input)
  if (Number.isNaN(date.getTime())) return '未知'
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function formatDateTime(input: string | number | Date): string {
  const date = input instanceof Date ? input : new Date(input)
  if (Number.isNaN(date.getTime())) return '未知'
  return `${formatDate(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function formatRelativeTime(input: string | number | Date, now: number = Date.now()): string {
  const date = input instanceof Date ? input : new Date(input)
  const time = date.getTime()
  if (Number.isNaN(time)) return '未知'
  const diffSeconds = Math.max(0, Math.floor((now - time) / 1000))
  if (diffSeconds < 60) return '刚刚'
  const diffMinutes = Math.floor(diffSeconds / 60)
  if (diffMinutes < 60) return `${diffMinutes} 分钟前`
  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours} 小时前`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays < 30) return `${diffDays} 天前`
  const diffMonths = Math.floor(diffDays / 30)
  if (diffMonths < 12) return `${diffMonths} 个月前`
  return `${Math.floor(diffDays / 365)} 年前`
}

export function sanitizeFileNamePart(value: string): string {
  return value.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/[. ]+$/g, '')
}

export function buildVsixFileName(
  publisher: string,
  name: string,
  version: string,
  targetPlatform?: string | null
): string {
  const platform = normalizePlatformId(targetPlatform)
  const platformSuffix = platform === UNIVERSAL_PLATFORM ? '' : `@${platform}`
  const raw = `${publisher}.${name}-${version}${platformSuffix}.vsix`
  return sanitizeFileNamePart(raw)
}
