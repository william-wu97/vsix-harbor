import assert from 'node:assert/strict'
import test from 'node:test'
import {
  extractOvsxVersionList,
  mapOvsxSummary,
  mapOvsxVersionVariants,
  normalizeOvsxFiles,
  type RawOvsxExtension
} from '../src/main/openvsxMapping'
import { normalizeSource, sourceHomeUrl, sourceLabel, sourceShortLabel } from '../src/shared/sources'

test('source helpers normalize and label registries', () => {
  assert.equal(normalizeSource('openvsx'), 'openvsx')
  assert.equal(normalizeSource('marketplace'), 'marketplace')
  assert.equal(normalizeSource(undefined), 'marketplace')
  assert.equal(normalizeSource('anything-else'), 'marketplace')
  assert.equal(sourceLabel('marketplace'), 'VS Code Marketplace')
  assert.equal(sourceLabel('openvsx'), 'Open VSX')
  assert.equal(sourceShortLabel('openvsx'), 'Open VSX')
  assert.equal(sourceHomeUrl('openvsx'), 'https://open-vsx.org/')
  assert.match(sourceHomeUrl('marketplace'), /marketplace\.visualstudio\.com/)
})

test('Open VSX search items map into extension summaries', () => {
  const summary = mapOvsxSummary({
    namespace: 'esbenp',
    name: 'prettier-vscode',
    version: '12.4.0',
    displayName: 'Prettier - Code formatter',
    description: 'Code formatter using prettier',
    verified: true,
    downloadCount: 10252440,
    averageRating: 4.35,
    reviewCount: 17,
    timestamp: '2026-03-16T19:14:43.319347Z',
    files: { icon: 'https://open-vsx.org/api/esbenp/prettier-vscode/12.4.0/file/icon.png' }
  })
  assert.equal(summary.id, 'esbenp.prettier-vscode')
  assert.equal(summary.publisher, 'esbenp')
  assert.equal(summary.publisherDisplayName, 'esbenp')
  assert.equal(summary.publisherVerified, true)
  assert.equal(summary.installs, 10252440)
  assert.equal(summary.rating, 4.35)
  assert.equal(summary.ratingCount, 17)
  assert.equal(summary.latestVersion, '12.4.0')
  assert.equal(summary.marketplaceUrl, 'https://open-vsx.org/extension/esbenp/prettier-vscode')
  assert.equal(summary.iconUrl, 'https://open-vsx.org/api/esbenp/prettier-vscode/12.4.0/file/icon.png')
  assert.deepEqual(summary.categories, [])
  assert.deepEqual(summary.tags, [])
})

test('Open VSX metadata summaries keep display names, categories and visible tags', () => {
  const summary = mapOvsxSummary({
    namespace: 'ms-python',
    namespaceDisplayName: 'Microsoft',
    name: 'python',
    version: '2026.14.0',
    displayName: 'Python',
    description: 'Python language support',
    verified: true,
    downloadCount: 68630826,
    averageRating: 3.875,
    reviewCount: 16,
    timestamp: '2026-12-10T03:46:40Z',
    categories: ['Programming Languages', 'Debuggers', 'Programming Languages'],
    tags: ['__ext_j2', 'python', 'yaml', 'python'],
    files: { icon: 'javascript:alert(1)' }
  })
  assert.equal(summary.publisherDisplayName, 'Microsoft')
  assert.deepEqual(summary.categories, ['Programming Languages', 'Debuggers'])
  assert.deepEqual(summary.tags, ['python', 'yaml'])
  assert.equal(summary.iconUrl, undefined)
})

test('Open VSX version list excludes aliases and keeps the latest version first', () => {
  const raw: RawOvsxExtension = {
    version: '2.0.0',
    versionAlias: ['latest'],
    allVersions: {
      latest: 'https://open-vsx.org/api/a/b/latest',
      '2.0.0': 'https://open-vsx.org/api/a/b/2.0.0',
      '1.0.0': 'https://open-vsx.org/api/a/b/1.0.0',
      preRelease: 'https://open-vsx.org/api/a/b/preRelease',
      '1.5.0-dev': 'https://open-vsx.org/api/a/b/1.5.0-dev'
    }
  }
  assert.deepEqual(extractOvsxVersionList(raw), ['2.0.0', '1.0.0', '1.5.0-dev'])
  assert.deepEqual(extractOvsxVersionList({ version: '1.2.3' }), ['1.2.3'])
  assert.deepEqual(
    extractOvsxVersionList({ version: '1.2.3', allVersions: { '1.2.3': 'x', '1.0.0': 'y' } }),
    ['1.2.3', '1.0.0']
  )
})

test('Open VSX version variants expose every platform download', () => {
  const raw: RawOvsxExtension = {
    namespace: 'ms-python',
    name: 'python',
    version: '2026.14.0',
    timestamp: '2026-12-10T03:46:40Z',
    engines: { vscode: '^1.95.0' },
    dependencies: [{ namespace: 'ms-python', extension: 'vscode-pylance' }],
    bundledExtensions: [
      { namespace: 'ms-python', extension: 'debugpy' },
      { namespace: 'ms-python', name: 'vscode-python-envs' }
    ],
    repository: 'https://github.com/Microsoft/vscode-python.git',
    bugs: 'https://github.com/Microsoft/vscode-python/issues',
    files: {
      readme: 'https://open-vsx.org/api/ms-python/python/2026.14.0/file/readme.md',
      changelog: 'https://open-vsx.org/api/ms-python/python/2026.14.0/file/changelog.md',
      license: 'https://open-vsx.org/api/ms-python/python/2026.14.0/file/LICENSE.txt',
      icon: 'https://open-vsx.org/api/ms-python/python/2026.14.0/file/icon.png'
    },
    downloads: {
      'darwin-arm64':
        'https://open-vsx.org/api/ms-python/python/darwin-arm64/2026.14.0/file/ms-python.python-2026.14.0@darwin-arm64.vsix',
      universal: 'https://open-vsx.org/api/ms-python/python/2026.14.0/file/ms-python.python-2026.14.0.vsix',
      'win32-x64':
        'https://open-vsx.org/api/ms-python/python/win32-x64/2026.14.0/file/ms-python.python-2026.14.0@win32-x64.vsix'
    }
  }
  const variants = mapOvsxVersionVariants(raw)
  assert.equal(variants.length, 3)
  const darwin = variants.find((item) => item.targetPlatform === 'darwin-arm64')
  assert.ok(darwin)
  assert.equal(darwin.version, '2026.14.0')
  assert.equal(darwin.engine, '^1.95.0')
  assert.equal(
    darwin.vsixUrl,
    'https://open-vsx.org/api/ms-python/python/darwin-arm64/2026.14.0/file/ms-python.python-2026.14.0@darwin-arm64.vsix'
  )
  assert.deepEqual(darwin.dependencies, ['ms-python.vscode-pylance'])
  assert.deepEqual(darwin.pack, ['ms-python.debugpy', 'ms-python.vscode-python-envs'])
  assert.equal(darwin.links.repository, 'https://github.com/Microsoft/vscode-python.git')
  assert.equal(darwin.links.support, 'https://github.com/Microsoft/vscode-python/issues')
  assert.equal(darwin.links.license, 'https://open-vsx.org/api/ms-python/python/2026.14.0/file/LICENSE.txt')
  assert.equal(darwin.assetBaseUrl, 'https://open-vsx.org/api/ms-python/python/2026.14.0/file')
  assert.equal(darwin.files.changelog, 'https://open-vsx.org/api/ms-python/python/2026.14.0/file/changelog.md')
  assert.equal(darwin.files.download, darwin.vsixUrl)
  assert.equal(darwin.properties['Microsoft.VisualStudio.Code.Engine'], '^1.95.0')
  const universal = variants.find((item) => item.targetPlatform === 'universal')
  assert.equal(
    universal?.vsixUrl,
    'https://open-vsx.org/api/ms-python/python/2026.14.0/file/ms-python.python-2026.14.0.vsix'
  )
})

test('Open VSX variants fall back to files.download and ignore unsafe urls', () => {
  const fallback = mapOvsxVersionVariants({
    version: '1.0.0',
    targetPlatform: 'alpine-arm64',
    files: {
      download: 'https://open-vsx.org/api/a/b/alpine-arm64/1.0.0/file/a.b-1.0.0.vsix'
    }
  })
  assert.equal(fallback.length, 1)
  assert.equal(fallback[0].targetPlatform, 'alpine-arm64')
  assert.equal(
    fallback[0].vsixUrl,
    'https://open-vsx.org/api/a/b/alpine-arm64/1.0.0/file/a.b-1.0.0.vsix'
  )
  assert.equal(fallback[0].assetBaseUrl, 'https://open-vsx.org/api/a/b/alpine-arm64/1.0.0/file')

  const unsafe = mapOvsxVersionVariants({
    version: '1.0.0',
    files: { download: 'javascript:alert(1)' },
    downloads: { 'win32-x64': 'javascript:alert(2)' }
  })
  assert.deepEqual(unsafe, [])
})

test('normalizeOvsxFiles keeps only http(s) urls', () => {
  assert.deepEqual(
    normalizeOvsxFiles({
      readme: 'https://open-vsx.org/api/a/b/1.0.0/file/readme.md',
      icon: 'http://example.com/icon.png',
      bad: 'javascript:alert(1)',
      missing: undefined
    }),
    {
      readme: 'https://open-vsx.org/api/a/b/1.0.0/file/readme.md',
      icon: 'http://example.com/icon.png'
    }
  )
})
