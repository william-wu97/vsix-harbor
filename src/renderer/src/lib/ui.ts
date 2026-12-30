export const QUICK_SEARCHES = ['Python', 'Prettier', 'AI', '中文语言包', '主题', 'Docker', 'Jupyter']

const CATEGORY_LABELS: Record<string, string> = {
  'Programming Languages': '编程语言',
  Themes: '主题',
  Debuggers: '调试器',
  Formatters: '格式化',
  Linters: '代码检查',
  Snippets: '代码片段',
  Education: '教程',
  'Machine Learning': '机器学习',
  'Data Science': '数据科学',
  Testing: '测试',
  'Extension Packs': '扩展包',
  'Language Packs': '语言包',
  Keymaps: '快捷键',
  'SCM Providers': '版本控制',
  Visualization: '可视化',
  Notebooks: 'Notebooks',
  Other: '其他',
  Azure: 'Azure',
  Chat: 'Chat',
  AI: 'AI'
}

export function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? category
}

export function cleanErrorMessage(error: unknown): string {
  let message = ''
  if (error instanceof Error) message = error.message
  else if (typeof error === 'string') message = error
  message = message
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^(?:[A-Za-z_$][\w$]*Error):\s*/, '')
    .trim()
  return message || '操作失败，请稍后重试'
}

export function isNotFoundMessage(message: string): boolean {
  return message.includes('未找到扩展')
}

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ')
}

export function isMacPlatform(platform: string): boolean {
  return platform === 'darwin'
}
