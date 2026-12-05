import { version } from '../package.json'

type ReportInput = {
  cameraState: string
  engineReady: boolean
  errorKind: string
  matches: number
  video: HTMLVideoElement | null
  track: MediaStreamTrack | null
}
// Deliberate allowlist: never serialize MediaStream, device IDs, codes or images.
export function cameraReport(input: ReportInput): string {
  const { video, track } = input
  const settings = track?.getSettings() as
    (MediaTrackSettings & { focusMode?: string; zoom?: number }) | undefined
  return [
    `CodeMemory ${version}`,
    `Webbläsare: ${navigator.userAgent}`,
    `HTTPS: ${window.isSecureContext === true}`,
    `Sida synlig: ${!document.hidden}`,
    `Kodläsare laddad: ${input.engineReady}`,
    `Kamerastatus: ${input.cameraState}`,
    `Feltyp: ${input.errorKind || 'inget'}`,
    `Antal kodträffar: ${input.matches}`,
    `Videostatus: ${video?.readyState ?? 'saknas'}`,
    `Videostorlek: ${video?.videoWidth ?? 0} × ${video?.videoHeight ?? 0}`,
    `Video pausad: ${video?.paused ?? 'saknas'}`,
    `Videotid: ${video ? video.currentTime.toFixed(2) : 0}`,
    `Avkodade videobilder: ${video?.getVideoPlaybackQuality?.().totalVideoFrames ?? 'okänt'}`,
    `Kameraspår: ${track?.readyState ?? 'saknas'}`,
    `Kamerariktning: ${settings?.facingMode ?? 'okänd'}`,
    `Bildfrekvens: ${settings?.frameRate ?? 'okänd'}`,
    `Fokusläge: ${settings?.focusMode ?? 'okänt'}`,
    `Zoom: ${settings?.zoom ?? 'okänd'}`,
  ].join('\n')
}
