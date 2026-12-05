// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { cameraReport } from './camera-report'
import { version } from '../package.json'
it('visar körmiljön men lämnar kameraidentifierare och bilddata utanför rapporten', () => {
  const video = document.createElement('video')
  Object.defineProperty(video, 'videoWidth', { value: 1280 })
  Object.defineProperty(video, 'videoHeight', { value: 720 })
  const track = {
    readyState: 'live',
    label: 'PRIVATE CAMERA LABEL',
    getSettings: () => ({
      deviceId: 'PRIVATE DEVICE ID',
      groupId: 'PRIVATE GROUP ID',
      facingMode: 'environment',
      width: 1280,
      height: 720,
      frameRate: 30,
    }),
  } as unknown as MediaStreamTrack
  const report = cameraReport({
    cameraState: 'ready',
    engineReady: true,
    errorKind: '',
    matches: 0,
    video,
    track,
  })
  expect(report).toContain(`CodeMemory ${version}`)
  expect(report).toContain('1280 × 720')
  expect(report).toContain('environment')
  expect(report.split('\n')).toContain('Antal kodträffar: 0')
  expect(report).not.toContain('PRIVATE')
  expect(report).not.toContain('data:image')
})
