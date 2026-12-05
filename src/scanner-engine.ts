import { prepareZXingModule } from '@yudiel/react-qr-scanner'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

// The component bundles a separate decoder instance. Configure that instance too;
// otherwise its default WASM URL points at an external CDN (blocked by our CSP).
prepareZXingModule({ overrides: { locateFile: () => wasmUrl } })
export async function prepareCameraEngine() {
  let timer: ReturnType<typeof setTimeout>
  try {
    await Promise.race([
      prepareZXingModule({ fireImmediately: true }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(new Error('Kodläsaren kunde inte laddas. Öppna appen online och försök igen.')),
          15000,
        )
      }),
    ])
  } finally {
    clearTimeout(timer!)
  }
}
