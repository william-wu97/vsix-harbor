import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pngToIco from 'png-to-ico'
import sharp from 'sharp'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const svgPath = path.join(root, 'build', 'icon.svg')
const buildDir = path.join(root, 'build')
const resourcesDir = path.join(root, 'resources')
const svg = fs.readFileSync(svgPath)

fs.mkdirSync(resourcesDir, { recursive: true })

async function renderPng(size, outputPath) {
  await sharp(svg, { density: 384 }).resize(size, size).png({ compressionLevel: 9 }).toFile(outputPath)
}

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vsix-harbor-icons-'))

try {
  await renderPng(1024, path.join(buildDir, 'icon.png'))
  await renderPng(512, path.join(resourcesDir, 'icon.png'))
  console.log('Rendered build/icon.png (1024) and resources/icon.png (512)')

  // Windows .ico (16, 32, 48, 256)
  const icoSizes = [16, 32, 48, 256]
  const icoSources = []
  for (const size of icoSizes) {
    const file = path.join(tempDir, `ico-${size}.png`)
    await renderPng(size, file)
    icoSources.push(file)
  }
  const icoBuffer = await pngToIco(icoSources)
  fs.writeFileSync(path.join(buildDir, 'icon.ico'), icoBuffer)
  console.log('Generated build/icon.ico')

  // macOS .icns via iconutil (macOS host only; the generated icon.icns is committed).
  if (process.platform === 'darwin') {
    const iconsetDir = path.join(tempDir, 'icon.iconset')
    fs.mkdirSync(iconsetDir, { recursive: true })
    const entries = [
      ['icon_16x16.png', 16],
      ['icon_16x16@2x.png', 32],
      ['icon_32x32.png', 32],
      ['icon_32x32@2x.png', 64],
      ['icon_128x128.png', 128],
      ['icon_128x128@2x.png', 256],
      ['icon_256x256.png', 256],
      ['icon_256x256@2x.png', 512],
      ['icon_512x512.png', 512],
      ['icon_512x512@2x.png', 1024]
    ]
    for (const [name, size] of entries) {
      await renderPng(size, path.join(iconsetDir, name))
    }
    execFileSync('iconutil', ['-c', 'icns', iconsetDir, '-o', path.join(buildDir, 'icon.icns')])
    console.log('Generated build/icon.icns')
  } else {
    console.log('Skipping icon.icns (iconutil is only available on macOS).')
  }
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true })
}
