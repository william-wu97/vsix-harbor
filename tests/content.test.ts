import assert from 'node:assert/strict'
import test from 'node:test'
import { renderAsset } from '../src/main/content'

const githubContext = {
  assetBaseUrl: 'https://publisher.gallerycdn.vsassets.io/extensions/publisher/ext/1.0.0/123',
  links: { repository: 'https://github.com/owner/repo.git' }
}

test('markdown is rendered to HTML', () => {
  const html = renderAsset('# Title\n\nHello **world** and `code`.', 'text/markdown', githubContext)
  assert.match(html, /<h1>Title<\/h1>/)
  assert.match(html, /<strong>world<\/strong>/)
  assert.match(html, /<code>code<\/code>/)
})

test('script tags, event handlers and javascript URLs are stripped', () => {
  const raw = [
    '# Safe',
    '',
    '<script>alert(1)</script>',
    '',
    '<img src="https://example.com/a.png" onerror="alert(1)">',
    '',
    '<a href="javascript:alert(1)" onclick="alert(2)">bad link</a>',
    '',
    '[markdown bad](javascript:alert(3))',
    '',
    '<iframe src="https://evil.example/embed"></iframe>'
  ].join('\n')
  const html = renderAsset(raw, 'text/markdown', githubContext)
  assert.doesNotMatch(html, /<script/i)
  assert.doesNotMatch(html, /onerror/i)
  assert.doesNotMatch(html, /onclick/i)
  assert.doesNotMatch(html, /javascript:/i)
  assert.doesNotMatch(html, /<iframe/i)
  assert.match(html, /<h1>Safe<\/h1>/)
  assert.match(html, /https:\/\/example\.com\/a\.png/)
})

test('raw HTML readmes are also sanitized', () => {
  const raw =
    '<html><body><h2>Old extension</h2><p>Hello</p><img src="https://example.com/icon.png" width="64" align="center"><a href="vbscript:msgbox(1)">x</a><object data="x"></object></body></html>'
  const html = renderAsset(raw, 'text/html; charset=utf-8', githubContext)
  assert.match(html, /<h2>Old extension<\/h2>/)
  assert.match(html, /width="64"/)
  assert.match(html, /align="center"/)
  assert.doesNotMatch(html, /vbscript:/i)
  assert.doesNotMatch(html, /<object/i)
  assert.doesNotMatch(html, /<body/i)
})

test('external links open in new tabs and anchored links stay local', () => {
  const html = renderAsset(
    '[docs](https://example.com/docs) and [local](#install) and <a href="mailto:hi@example.com">mail</a>',
    'text/markdown',
    githubContext
  )
  assert.match(html, /href="https:\/\/example\.com\/docs"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/)
  assert.match(html, /href="#install"/)
  assert.doesNotMatch(html, /href="#install"[^>]*target="_blank"/)
  assert.match(html, /href="mailto:hi@example\.com"[^>]*target="_blank"/)
})

test('relative images and links resolve against the GitHub repository', () => {
  const html = renderAsset(
    '![shot](./docs/shot.png)\n\n[guide](guide/setup.md)\n\n![root](/assets/logo.svg)',
    'text/markdown',
    githubContext
  )
  assert.match(html, /src="https:\/\/raw\.githubusercontent\.com\/owner\/repo\/HEAD\/docs\/shot\.png"/)
  assert.match(html, /href="https:\/\/github\.com\/owner\/repo\/blob\/HEAD\/guide\/setup\.md"/)
  assert.match(html, /src="https:\/\/raw\.githubusercontent\.com\/owner\/repo\/HEAD\/assets\/logo\.svg"/)
  assert.match(html, /loading="lazy"/)
  assert.match(html, /decoding="async"/)
})

test('relative urls fall back to Marketplace asset base without GitHub repository', () => {
  const html = renderAsset(
    '![shot](docs/shot.png)\n\n[guide](docs/guide.md)',
    'text/markdown',
    { assetBaseUrl: githubContext.assetBaseUrl, links: {} }
  )
  assert.match(html, /src="https:\/\/publisher\.gallerycdn\.vsassets\.io\/extensions\/publisher\/ext\/1\.0\.0\/123\/docs\/shot\.png"/)
  assert.match(html, /href="https:\/\/publisher\.gallerycdn\.vsassets\.io\/extensions\/publisher\/ext\/1\.0\.0\/123\/docs\/guide\.md"/)
})

test('data images are allowed, dangerous data documents and images without sources are dropped', () => {
  const html = renderAsset(
    '![dot](data:image/png;base64,iVBORw0KGgo=)\n\n<img alt="no src">\n\n[x](data:text/html;base64,PHNjcmlwdD4=)',
    'text/markdown',
    githubContext
  )
  assert.match(html, /src="data:image\/png;base64,iVBORw0KGgo="/)
  assert.doesNotMatch(html, /no src/)
  assert.doesNotMatch(html, /data:text\/html/i)
})

test('task list checkboxes are kept disabled while other inputs are neutralized', () => {
  const html = renderAsset(
    '- [x] done\n- [ ] todo\n\n<input type="text" value="evil">',
    'text/markdown',
    githubContext
  )
  assert.match(html, /type="checkbox"[^>]*disabled/)
  assert.doesNotMatch(html, /type="text"/)
})

test('empty content renders to an empty string', () => {
  assert.equal(renderAsset('   ', 'text/markdown', githubContext), '')
})
