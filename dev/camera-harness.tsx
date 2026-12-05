// Development only; Vite's production build does not include this entry point.
// A different localhost port keeps test records separate from the user's database.
import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import App from '../src/App'
import '../src/theme.css'
const canvas = document.createElement('canvas')
canvas.width = 1080
canvas.height = 1920
const ctx = canvas.getContext('2d')!
let current: HTMLImageElement | null = null
let tick = 0
const draw = () => {
  ctx.fillStyle = '#eee9df'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  if (current)
    ctx.drawImage(
      current,
      (canvas.width - current.width) / 2,
      (canvas.height - current.height) / 2 + (tick % 2),
    )
  tick++
}
export function Harness() {
  const [started, setStarted] = useState(false)
  const [error, setError] = useState('')
  async function show(kind: 'ean13' | 'qr') {
    try {
      const image = new Image()
      image.src = `/test-fixtures/${kind}.png`
      await image.decode()
      current = image
    } catch (cause) {
      setError(String(cause))
    }
  }
  function start() {
    draw()
    setInterval(draw, 100)
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: async () => canvas.captureStream(10),
        enumerateDevices: async () => [],
      },
    })
    setStarted(true)
  }
  return (
    <>
      <div
        style={{
          position: 'fixed',
          bottom: 0,
          zIndex: 1000,
          background: 'white',
          padding: 12,
          border: '2px solid teal',
          display: 'flex',
          flexWrap: 'wrap',
          maxWidth: '100vw',
          gap: 12,
        }}
      >
        <b>Enbart lokal testkamera</b>
        {!started && <button onClick={start}>Starta testkamera</button>}
        <button onClick={() => void show('ean13')}>Visa EAN i kameran</button>
        <button onClick={() => void show('qr')}>Visa QR i kameran</button>
        <button
          onClick={() => {
            current = null
          }}
        >
          Dölj kod
        </button>
        <span>{error}</span>
      </div>
      {started && <App />}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<Harness />)
