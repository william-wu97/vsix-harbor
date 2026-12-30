import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildVsixFileName,
  formatBytes,
  formatCompactNumber,
  formatEta,
  formatRelativeTime,
  sanitizeFileNamePart
} from '../src/shared/format'
import { detectHostPlatform, normalizePlatformId, platformLabel } from '../src/shared/platforms'
import { isValidExtensionId, normalizeExtensionId, parseMarketplaceTarget } from '../src/shared/target'
import { isSafeExternalUrl, safeHttpUrl } from '../src/shared/url'
import { choosePlatform, groupVersions, isPlatformCompatible, sortVariants } from '../src/renderer/src/lib/versions'
import type { ExtensionVersionInfo } from '../src/shared/types'

function variant(version: string, platform: string): ExtensionVersionInfo {
  return {
    version,
    targetPlatform: platform,
    lastUpdated: '2026-01-01T00:00:00Z',
    dependencies: [],
    pack: [],
    links: {},
    files: {},
    properties: {}
  }
}

test('platform helpers detect and normalize target platforms', () => {
  assert.equal(detectHostPlatform('darwin', 'arm64'), 'darwin-arm64')
  assert.equal(detectHostPlatform('win32', 'x64'), 'win32-x64')
  assert.equal(detectHostPlatform('linux', 'arm'), 'linux-armhf')
  assert.equal(detectHostPlatform('freebsd', 'x64'), 'universal')
  assert.equal(normalizePlatformId(null), 'universal')
  assert.equal(normalizePlatformId(''), 'universal')
  assert.equal(platformLabel('darwin-arm64'), 'macOS Apple Silicon')
  assert.equal(platformLabel('unknown-target'), 'unknown-target')
})

test('vsix file names follow convention and are filesystem safe', () => {
  assert.equal(
    buildVsixFileName('esbenp', 'prettier-vscode', '12.4.0', 'universal'),
    'esbenp.prettier-vscode-12.4.0.vsix'
  )
  assert.equal(
    buildVsixFileName('ms-python', 'python', '2026.15.2026121701', 'darwin-arm64'),
    'ms-python.python-2026.15.2026121701@darwin-arm64.vsix'
  )
  assert.equal(
    buildVsixFileName('foo', 'bar', '1.0.0/../../evil', null),
    'foo.bar-1.0.0_.._.._evil.vsix'
  )
  assert.equal(sanitizeFileNamePart('a:b*c?d"e<f>g|h. '), 'a_b_c_d_e_f_g_h')
})

test('marketplace target parser handles ids, item URLs and URIs', () => {
  assert.equal(parseMarketplaceTarget('ms-python.python'), 'ms-python.python')
  assert.equal(parseMarketplaceTarget('  esbenp.prettier-vscode  '), 'esbenp.prettier-vscode')
  assert.equal(
    parseMarketplaceTarget('https://marketplace.visualstudio.com/items?itemName=ms-python.python'),
    'ms-python.python'
  )
  assert.equal(
    parseMarketplaceTarget('https://marketplace.visualstudio.com/items?itemName=MS-Python.Python&tab=overview'),
    'ms-python.python'
  )
  assert.equal(parseMarketplaceTarget('vscode:extension/ms-vscode.cpptools'), 'ms-vscode.cpptools')
  // Uppercase dotted phrases must stay regular search queries on the official Marketplace.
  assert.equal(parseMarketplaceTarget('Node.js'), null)
  assert.equal(parseMarketplaceTarget('Vue.js'), null)
  // Other hosts and junk are not direct targets.
  assert.equal(parseMarketplaceTarget('https://example.com/items?itemName=foo.bar'), null)
  assert.equal(parseMarketplaceTarget('python'), null)
  assert.equal(parseMarketplaceTarget('not an id'), null)
  assert.equal(parseMarketplaceTarget(''), null)
})

test('marketplace target parser supports Open VSX URLs, mixed-case ids and sources', () => {
  assert.equal(
    parseMarketplaceTarget('https://open-vsx.org/extension/golang/Go'),
    'golang.Go'
  )
  assert.equal(
    parseMarketplaceTarget('https://open-vsx.org/extension/Anthropic/claude-code/2.1.358', 'marketplace'),
    'Anthropic.claude-code'
  )
  // Official bare ids remain lowercase-only even when an Open VSX URL is pasted.
  assert.equal(parseMarketplaceTarget('golang.Go', 'marketplace'), null)
  assert.equal(parseMarketplaceTarget('golang.Go', 'openvsx'), 'golang.Go')
  assert.equal(parseMarketplaceTarget('Anthropic.claude-code', 'openvsx'), 'Anthropic.claude-code')
  assert.equal(parseMarketplaceTarget('vscode:extension/golang.Go', 'openvsx'), 'golang.Go')
  assert.equal(parseMarketplaceTarget('vscode:extension/MS-Python.Python'), 'ms-python.python')
  // Direct-looking queries are allowed for Open VSX; not-found falls back to text search in the app.
  assert.equal(parseMarketplaceTarget('Node.js', 'openvsx'), 'Node.js')
})

test('extension id validation', () => {
  assert.equal(isValidExtensionId('ms-python.python'), true)
  assert.equal(isValidExtensionId('not-an-id'), false)
  assert.equal(normalizeExtensionId('  MS-Python.Python '), 'ms-python.python')
})

test('url safety checks', () => {
  assert.equal(isSafeExternalUrl('https://example.com'), true)
  assert.equal(isSafeExternalUrl('mailto:test@example.com'), true)
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false)
  assert.equal(isSafeExternalUrl('file:///etc/passwd'), false)
  assert.equal(safeHttpUrl('javascript:alert(1)'), undefined)
  assert.equal(safeHttpUrl('https://example.com/a?b=1'), 'https://example.com/a?b=1')
})

test('formatting helpers produce compact, readable values', () => {
  assert.equal(formatBytes(0), '0 B')
  assert.equal(formatBytes(3643663), '3.5 MB')
  assert.equal(formatBytes(8870049), '8.5 MB')
  assert.equal(formatEta(16), '16 秒')
  assert.equal(formatEta(125), '2 分 5 秒')
  assert.equal(formatEta(7200), '2 小时')
  const now = Date.parse('2026-12-29T12:00:00Z')
  assert.equal(formatRelativeTime('2026-12-29T11:59:40Z', now), '刚刚')
  assert.equal(formatRelativeTime('2026-12-29T11:30:00Z', now), '30 分钟前')
  assert.equal(formatRelativeTime('2026-12-27T12:00:00Z', now), '2 天前')
  assert.ok(formatCompactNumber(250618431).includes('亿'))
  assert.ok(formatCompactNumber(0) === '0')
})

test('version grouping and platform selection prefer requested, host, universal', () => {
  const versions = [
    variant('2.0.0', 'darwin-arm64'),
    variant('2.0.0', 'win32-x64'),
    variant('2.0.0', 'linux-x64'),
    variant('1.0.0', 'universal'),
    variant('0.9.0', 'win32-x64')
  ]
  const groups = groupVersions(versions)
  assert.equal(groups.length, 3)
  assert.deepEqual(groups[0].variants.map((item) => item.targetPlatform), ['darwin-arm64', 'win32-x64', 'linux-x64'])

  assert.equal(choosePlatform(groups[0].variants, 'darwin-arm64', 'auto'), 'darwin-arm64')
  assert.equal(choosePlatform(groups[0].variants, 'darwin-arm64', 'win32-x64'), 'win32-x64')
  assert.equal(choosePlatform(groups[0].variants, 'darwin-x64', 'auto'), 'darwin-arm64')
  assert.equal(choosePlatform(groups[1].variants, 'darwin-arm64', 'win32-x64'), 'universal')
  assert.equal(choosePlatform([], 'darwin-arm64', 'auto'), 'universal')

  const sorted = sortVariants(groups[0].variants, 'darwin-arm64', 'linux-x64')
  assert.equal(sorted[0].targetPlatform, 'linux-x64')
  assert.equal(sorted[1].targetPlatform, 'darwin-arm64')

  assert.equal(isPlatformCompatible('universal', 'darwin-arm64'), true)
  assert.equal(isPlatformCompatible('darwin-arm64', 'darwin-arm64'), true)
  assert.equal(isPlatformCompatible('win32-x64', 'darwin-arm64'), false)
})
