import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Loader2, RefreshCw } from 'lucide-react'
import type {
  AppInfo,
  AppSettings,
  DownloadTask,
  EnqueueRequest,
  EnqueueResult,
  MarketplaceSource,
  SettingsPatch
} from '@shared/types'
import { platformLabel } from '@shared/platforms'
import { DEFAULT_SOURCE, normalizeSource, sourceShortLabel } from '@shared/sources'
import { TitleBar } from './components/TitleBar'
import { Sidebar, type ViewKey } from './components/Sidebar'
import { ToastViewport } from './components/Toasts'
import { Logo } from './components/Logo'
import { useToasts } from './hooks/useToasts'
import { useDiscover } from './hooks/useDiscover'
import { DiscoverPage } from './pages/DiscoverPage'
import { DetailPage } from './pages/DetailPage'
import { QueuePage } from './pages/QueuePage'
import { LibraryPage } from './pages/LibraryPage'
import { SettingsPage } from './pages/SettingsPage'
import { cleanErrorMessage, isNotFoundMessage } from './lib/ui'

export default function App() {
  const [view, setView] = useState<ViewKey>('discover')
  const [detailStack, setDetailStack] = useState<string[]>([])
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null)
  const [tasks, setTasks] = useState<DownloadTask[]>([])
  const [bootError, setBootError] = useState<string | null>(null)
  const [bootAttempt, setBootAttempt] = useState(0)
  const [openingDirect, setOpeningDirect] = useState(false)

  const activeSource: MarketplaceSource = settings?.source ?? DEFAULT_SOURCE
  const { toasts, push: pushToast, dismiss } = useToasts()
  const discover = useDiscover(activeSource)

  const mainRef = useRef<HTMLElement>(null)
  const scrollPositions = useRef<Record<string, number>>({})
  const viewRef = useRef<ViewKey>(view)
  const detailIdRef = useRef<string | null>(null)
  const settingsRef = useRef<AppSettings | null>(settings)
  const tasksRef = useRef<DownloadTask[]>(tasks)
  const discoverQueryRef = useRef('')
  const openingDirectRef = useRef(false)

  const detailId = detailStack.length > 0 ? detailStack[detailStack.length - 1] : null
  viewRef.current = view
  detailIdRef.current = detailId
  settingsRef.current = settings
  tasksRef.current = tasks
  discoverQueryRef.current = discover.query

  useEffect(() => {
    let active = true
    setBootError(null)
    const api = window.vsixHarbor
    if (!api) {
      setBootError('预加载脚本未成功加载，请重新启动应用。')
      return
    }
    Promise.all([api.settings.get(), api.app.info(), api.downloads.list()])
      .then(([loadedSettings, info, initialTasks]) => {
        if (!active) return
        settingsRef.current = loadedSettings
        setSettings(loadedSettings)
        setAppInfo(info)
        setTasks(initialTasks)
      })
      .catch((caught) => {
        if (active) setBootError(cleanErrorMessage(caught))
      })
    return () => {
      active = false
    }
  }, [bootAttempt])

  useEffect(() => {
    const api = window.vsixHarbor
    if (!api) return
    const unsubscribe = api.downloads.onUpdated((nextTasks) => {
      setTasks(nextTasks)
    })
    return unsubscribe
  }, [])

  const theme = settings?.theme ?? 'system'
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const applyTheme = (): void => {
      const resolved = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme
      document.documentElement.dataset.theme = resolved
      document.documentElement.style.colorScheme = resolved
    }
    applyTheme()
    if (theme !== 'system') return
    media.addEventListener('change', applyTheme)
    return () => media.removeEventListener('change', applyTheme)
  }, [theme])

  useLayoutEffect(() => {
    const element = mainRef.current
    if (!element) return
    if (detailId) {
      element.scrollTop = 0
    } else {
      element.scrollTop = scrollPositions.current[view] ?? 0
    }
  }, [view, detailId])

  function saveScroll(): void {
    if (!detailIdRef.current && mainRef.current) {
      scrollPositions.current[viewRef.current] = mainRef.current.scrollTop
    }
  }

  function goToView(next: ViewKey): void {
    saveScroll()
    setDetailStack([])
    setView(next)
  }

  function openDetail(extensionId: string): void {
    const target = extensionId.trim()
    if (!target) return
    saveScroll()
    setView('discover')
    setDetailStack((stack) => (stack[stack.length - 1] === target ? stack : [...stack, target]))
  }

  function goBack(): void {
    setDetailStack((stack) => stack.slice(0, -1))
  }

  async function openDirect(target: string, fallbackQuery: string, source: MarketplaceSource): Promise<void> {
    if (openingDirectRef.current) return
    openingDirectRef.current = true
    setOpeningDirect(true)
    const originQuery = fallbackQuery.trim()
    const originView = viewRef.current
    const originDetail = detailIdRef.current
    const originSource = normalizeSource(source)
    const isStale = (): boolean =>
      discoverQueryRef.current.trim() !== originQuery ||
      viewRef.current !== originView ||
      detailIdRef.current !== originDetail ||
      normalizeSource(settingsRef.current?.source) !== originSource
    try {
      await window.vsixHarbor.marketplace.getExtension({ extensionId: target, source: originSource })
      if (isStale()) return
      openDetail(target)
    } catch (caught) {
      if (isStale()) return
      const message = cleanErrorMessage(caught)
      if (isNotFoundMessage(message) && fallbackQuery) {
        pushToast({
          kind: 'info',
          title: '未找到该扩展，已改为搜索',
          message: `无法在 ${sourceShortLabel(originSource)} 直达 ${target}，正在搜索 “${fallbackQuery}”`
        })
        discover.searchAsText()
      } else {
        pushToast({ kind: 'error', title: '无法打开扩展', message })
      }
    } finally {
      openingDirectRef.current = false
      setOpeningDirect(false)
    }
  }

  function handleSubmitSearch(): void {
    const target = discover.directTarget
    if (target) {
      if (!openingDirectRef.current) void openDirect(target, discover.query.trim(), activeSource)
    } else {
      discover.submitNow()
    }
  }

  function handleOpenDirect(): void {
    if (openingDirectRef.current) return
    if (discover.directTarget) {
      void openDirect(discover.directTarget, discover.query.trim(), activeSource)
    }
  }

  function handleSourceChange(nextSource: MarketplaceSource): void {
    if (nextSource === activeSource) return
    void updateSettings({ source: nextSource })
  }

  async function updateSettings(patch: SettingsPatch): Promise<AppSettings | null> {
    const previous = settingsRef.current
    if (previous) {
      const optimistic = { ...previous, ...patch }
      settingsRef.current = optimistic
      setSettings(optimistic)
    }
    try {
      const next = await window.vsixHarbor.settings.update(patch)
      settingsRef.current = next
      setSettings(next)
      return next
    } catch (caught) {
      if (previous) {
        settingsRef.current = previous
        setSettings(previous)
      }
      pushToast({ kind: 'error', title: '设置保存失败', message: cleanErrorMessage(caught) })
      return null
    }
  }

  async function openDownloadFolder(): Promise<void> {
    try {
      await window.vsixHarbor.settings.openDownloadFolder()
    } catch (caught) {
      pushToast({ kind: 'error', title: '无法打开下载目录', message: cleanErrorMessage(caught) })
    }
  }

  async function handleEnqueue(request: EnqueueRequest): Promise<EnqueueResult> {
    try {
      const result = await window.vsixHarbor.downloads.enqueue(request)
      if (result.ok && result.task) {
        const task = result.task
        pushToast({
          kind: 'success',
          title: '已加入下载队列',
          message: `${sourceShortLabel(task.source)} · ${task.displayName} v${task.version} · ${platformLabel(task.targetPlatform)}`,
          action: {
            label: '查看下载队列',
            onClick: () => goToView('queue')
          }
        })
      }
      return result
    } catch (caught) {
      return { ok: false, error: cleanErrorMessage(caught) }
    }
  }

  async function handleRedownload(task: DownloadTask): Promise<void> {
    const result = await handleEnqueue({
      source: normalizeSource(task.source),
      extensionId: task.extensionId,
      version: task.version,
      targetPlatform: task.targetPlatform
    })
    if (!result.ok && result.error) {
      pushToast({ kind: 'error', title: '无法重新下载', message: result.error })
    }
  }

  async function handleCancel(id: string): Promise<void> {
    try {
      await window.vsixHarbor.downloads.cancel(id)
    } catch (caught) {
      pushToast({ kind: 'error', title: '取消失败', message: cleanErrorMessage(caught) })
    }
  }

  async function handleRetry(id: string): Promise<void> {
    try {
      const result = await window.vsixHarbor.downloads.retry(id)
      if (!result.ok && result.error) {
        pushToast({ kind: 'error', title: '重试失败', message: result.error })
      }
    } catch (caught) {
      pushToast({ kind: 'error', title: '重试失败', message: cleanErrorMessage(caught) })
    }
  }

  async function handleRemove(id: string): Promise<void> {
    const target = tasksRef.current.find((task) => task.id === id)
    try {
      await window.vsixHarbor.downloads.remove(id)
      if (target?.status === 'completed') {
        pushToast({
          kind: 'info',
          title: '已移除下载记录',
          message: 'VSIX 文件仍保留在下载目录中'
        })
      }
    } catch (caught) {
      pushToast({ kind: 'error', title: '移除失败', message: cleanErrorMessage(caught) })
    }
  }

  async function handleClearHistory(): Promise<void> {
    try {
      await window.vsixHarbor.downloads.clearHistory()
      pushToast({ kind: 'success', title: '已清空下载记录', message: '磁盘上的 VSIX 文件仍然保留' })
    } catch (caught) {
      pushToast({ kind: 'error', title: '清空失败', message: cleanErrorMessage(caught) })
      throw caught
    }
  }

  async function handleOpenFile(id: string): Promise<void> {
    try {
      await window.vsixHarbor.downloads.openFile(id)
    } catch (caught) {
      pushToast({ kind: 'error', title: '无法打开文件', message: cleanErrorMessage(caught) })
    }
  }

  async function handleShowInFolder(id: string): Promise<void> {
    try {
      await window.vsixHarbor.downloads.showInFolder(id)
    } catch (caught) {
      pushToast({ kind: 'error', title: '无法定位文件', message: cleanErrorMessage(caught) })
    }
  }

  if (bootError) {
    return (
      <div className="app-shell">
        <TitleBar />
        <div className="boot-screen">
          <Logo size={64} />
          <div className="boot-title">工作台启动失败</div>
          <div className="boot-sub">{bootError}</div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setSettings(null)
              setAppInfo(null)
              setBootError(null)
              setBootAttempt((value) => value + 1)
            }}
          >
            <RefreshCw size={15} strokeWidth={2} />
            重试
          </button>
        </div>
      </div>
    )
  }

  if (!settings || !appInfo) {
    return (
      <div className="app-shell">
        <TitleBar />
        <div className="boot-screen">
          <Logo size={68} />
          <div className="boot-title">VSIX Harbor</div>
          <div className="boot-sub">正在准备扩展工作台…</div>
          <Loader2 size={20} className="spin boot-spinner" />
        </div>
      </div>
    )
  }

  const hostPlatform = appInfo.hostPlatform
  const activeCount = tasks.filter(
    (task) => task.status === 'queued' || task.status === 'downloading'
  ).length
  const failedCount = tasks.filter((task) => task.status === 'error').length
  const completedCount = tasks.filter((task) => task.status === 'completed').length

  let content: ReactNode
  if (view === 'discover') {
    if (detailId) {
      content = (
        <DetailPage
          key={`${activeSource}:${detailId}`}
          extensionId={detailId}
          source={activeSource}
          hostPlatform={hostPlatform}
          defaultPlatformSetting={settings.defaultPlatform}
          downloadDir={settings.downloadDir}
          tasks={tasks}
          onBack={goBack}
          onOpenDetail={openDetail}
          onEnqueue={handleEnqueue}
          onOpenQueue={() => goToView('queue')}
          pushToast={pushToast}
        />
      )
    } else {
      content = (
        <DiscoverPage
          discover={discover}
          source={activeSource}
          hostPlatform={hostPlatform}
          openingDirect={openingDirect}
          onOpenDetail={openDetail}
          onSubmitSearch={handleSubmitSearch}
          onOpenDirect={handleOpenDirect}
          onChangeSource={handleSourceChange}
        />
      )
    }
  } else if (view === 'queue') {
    content = (
      <QueuePage
        tasks={tasks}
        onCancel={handleCancel}
        onRetry={handleRetry}
        onRemove={handleRemove}
        onGoDiscover={() => goToView('discover')}
      />
    )
  } else if (view === 'library') {
    content = (
      <LibraryPage
        tasks={tasks}
        onShowInFolder={handleShowInFolder}
        onOpenFile={handleOpenFile}
        onRedownload={handleRedownload}
        onRemove={handleRemove}
        onClearHistory={handleClearHistory}
        onGoDiscover={() => goToView('discover')}
      />
    )
  } else {
    content = (
      <SettingsPage
        settings={settings}
        appInfo={appInfo}
        hostPlatform={hostPlatform}
        onUpdate={updateSettings}
        onOpenDownloadFolder={openDownloadFolder}
        pushToast={pushToast}
      />
    )
  }

  return (
    <div className="app-shell">
      <TitleBar />
      <div className="app-body">
        <Sidebar
          view={view}
          activeCount={activeCount}
          failedCount={failedCount}
          completedCount={completedCount}
          downloadDir={settings.downloadDir}
          theme={settings.theme}
          version={appInfo.version}
          onNavigate={goToView}
          onThemeChange={(nextTheme) => {
            void updateSettings({ theme: nextTheme })
          }}
          onOpenDownloadFolder={() => void openDownloadFolder()}
        />
        <main className="main-area" ref={mainRef}>
          {content}
        </main>
      </div>
      <ToastViewport toasts={toasts} onDismiss={dismiss} />
    </div>
  )
}
