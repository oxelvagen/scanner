import QRCode from 'qrcode'
import bwipjs from 'bwip-js/node'
import { mkdir, writeFile } from 'node:fs/promises'
await mkdir('test-fixtures', { recursive: true })
await QRCode.toFile('test-fixtures/qr.png', 'CodeMemory QR – åäö', { width: 480, margin: 4 })
await writeFile(
  'test-fixtures/ean13.png',
  await bwipjs.toBuffer({
    bcid: 'ean13',
    text: '0012345678905',
    scale: 4,
    height: 25,
    padding: 20,
    backgroundcolor: 'ffffff',
  }),
)
