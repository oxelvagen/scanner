import { it, expect } from 'vitest'
import { decodePixels } from './barcode'
import './barcode-test-setup'
import sharp from 'sharp'
import bwipjs from 'bwip-js/node'
it.each([0, 15, 30, 45, 60, 75, 90, 135])('camera frame EAN-13 at %i degrees', async (angle) => {
  const barcode = await bwipjs.toBuffer({
    bcid: 'ean13',
    text: '0012345678905',
    scale: 3,
    height: 12,
    padding: 15,
    backgroundcolor: 'FFFFFF',
  })
  const tilted = await sharp(barcode).rotate(angle, { background: '#eee9df' }).png().toBuffer()
  const frame = await sharp({
    create: { width: 1280, height: 720, channels: 4, background: '#eee9df' },
  })
    .composite([{ input: tilted, gravity: 'center' }])
    .blur(0.4)
    .raw()
    .toBuffer({ resolveWithObject: true })
  const result = await decodePixels(
    new Uint8ClampedArray(frame.data),
    frame.info.width,
    frame.info.height,
  )
  expect(result).toBe('0012345678905')
})
