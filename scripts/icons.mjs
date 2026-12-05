import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ScanIcon } from '@phosphor-icons/react/dist/ssr'
import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'
await mkdir('public', { recursive: true })
const mark = Buffer.from(
  renderToStaticMarkup(createElement(ScanIcon, { size: 320, color: '#b6edda', weight: 'bold' })),
)
for (const size of [192, 512]) {
  const icon = await sharp(mark)
    .resize(Math.round(size * 0.58))
    .png()
    .toBuffer()
  await sharp({ create: { width: size, height: size, channels: 4, background: '#006b58' } })
    .composite([{ input: icon, gravity: 'center' }])
    .png()
    .toFile(`public/icon-${size}.png`)
}
await sharp('public/icon-512.png').resize(180, 180).png().toFile('public/apple-touch-icon.png')
await sharp('public/icon-512.png').png().toFile('public/icon-maskable-512.png')
