import { prepareZXingModule as prepareComponentEngine } from '@yudiel/react-qr-scanner'
import { readFileSync } from 'node:fs'
import { prepareZXingModule } from 'zxing-wasm/reader'
const bytes = readFileSync('node_modules/zxing-wasm/dist/reader/zxing_reader.wasm')
prepareZXingModule({
  overrides: {
    wasmBinary: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  },
})

// The ready-made camera component has its own bundled engine instance.

prepareComponentEngine({
  overrides: {
    wasmBinary: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  },
})
