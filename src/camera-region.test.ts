import { expect, it } from 'vitest'
import { visibleCameraRegion } from './camera-region'
it('behåller upplösningen men beskär den stående 1080 × 1920-bilden till mobilens förhandsvisning', () => {
  expect(visibleCameraRegion(1080, 1920, 342, 310)).toEqual({
    x: 0,
    y: 470,
    width: 1080,
    height: 979,
  })
})
it('beskär i sidled för en liggande kamerabild', () => {
  expect(visibleCameraRegion(1920, 1080, 342, 310)).toEqual({
    x: 364,
    y: 0,
    width: 1191,
    height: 1080,
  })
})
it('läser hela bilden när videons layout ännu inte är mätbar', () => {
  expect(visibleCameraRegion(1080, 1920, 0, 0)).toEqual({ x: 0, y: 0, width: 1080, height: 1920 })
})
