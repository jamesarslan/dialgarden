import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, Circle, Play, Square, X } from 'lucide-react'
import { letters, limit, names, tracks, type Song } from './model.ts'
import type { Engine, Position } from './engine.ts'

export const format = (n: number) => String(n).padStart(2, '0')
export const accent = (i: number) => ({ '--accent': tracks[i].color }) as CSSProperties

export function Knob({
  label,
  value,
  set,
  min = 0,
  max = 100,
  reset = 50,
  large = false,
  suffix = '%',
  context = '',
}: {
  label: string
  value: number
  set: (v: number) => void
  min?: number
  max?: number
  reset?: number
  large?: boolean
  suffix?: string
  context?: string
}) {
  const pointer = useRef({ y: 0, value: 0 })
  const [active, setActive] = useState(false)
  const angle = (264 * (value - min)) / (max - min)
  const update = (v: number) => set(limit(Math.round(v), min, max))
  const title = [context, label].filter(Boolean).join(' ')
  return (
    <div
      className={`knob ${large ? 'large' : ''} ${active ? 'adjusting' : ''}`}
      style={{ '--angle': angle + 'deg' } as CSSProperties}
    >
      <div
        role="slider"
        aria-label={title}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={value + suffix}
        tabIndex={0}
        className="dial"
        title={`${title} · ${value}${suffix} — drag up or down. Double-click to reset.`}
        onKeyDown={(e) => {
          if (e.key === 'Home') update(min)
          else if (e.key === 'End') update(max)
          else if (['ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp'].includes(e.key))
            update(value + (e.shiftKey ? 5 : 1) * (['ArrowUp', 'ArrowRight'].includes(e.key) ? 1 : -1))
          else return
          e.preventDefault()
        }}
        onDoubleClick={() => update(reset)}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          pointer.current = { y: e.clientY, value }
          setActive(true)
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
          const delta = pointer.current.y - e.clientY
          update(pointer.current.value + (delta * (max - min)) / (e.shiftKey ? 500 : 130))
        }}
        onLostPointerCapture={() => setActive(false)}
      >
        <div className="handle">
          <i />
        </div>
      </div>
      <div className="knob-label">
        <span>{label}</span>
        <b>
          {value}
          {suffix}
        </b>
      </div>
    </div>
  )
}

export function Voice({ i }: { i: number }) {
  const paths = [
    'M2 12C3 12 3 3 6 3S9 20 12 20S15 8 17 8S20 12 22 12',
    'M2 12H4L6 4L9 20L11 7L13 16L15 9L17 14L19 11L20 12H22',
    'M3 17V8M7 21V3M11 18V6M15 16V8M19 14V10M22 13V11',
    'M3 18L6 6L9 18L12 6L15 18L18 6L21 18',
    'M2 13H5L7 4L10 20L13 7L16 15L19 13H22',
    'M2 17V7H9V17H16V7H22',
    'M2 18L8 6V18L15 6V18L22 6',
    'M2 12Q7 0 12 12T22 12',
  ]
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d={paths[i]} />
    </svg>
  )
}

function Scope({
  engine,
  song,
  pattern,
  playing,
}: {
  engine: Engine
  song: Song
  pattern: number
  playing: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const node = canvas.current!
    const ctx = node.getContext('2d')
    if (!ctx) return
    const signal = new Float32Array(1024)
    const preview = song.patterns[pattern].map((row) => row.map((c) => (c?.velocity ?? 0) / 100))
    let raf = 0
    function draw(g: CanvasRenderingContext2D) {
      const w = node.width,
        h = node.height
      g.clearRect(0, 0, w, h)
      if (playing && engine.analyser) engine.analyser.getFloatTimeDomainData(signal)
      g.strokeStyle = '#ffae65'
      g.lineWidth = 2.8
      g.beginPath()
      for (let x = 0; x < w; x += 5) {
        const p = (16 * x) / w
        const step = Math.floor(p)
        const envelope = preview.reduce((sum, row) => sum + row[step], 0) * Math.exp(-2.2 * (p - step))
        const texture = 0.6 + 0.4 * Math.sin(x * 12.26) * Math.cos(x * 0.51)
        const y = playing
          ? Math.abs(signal[Math.floor((x / w) * signal.length)]) * 1.15
          : envelope * texture * 0.24
        const size = limit((y * h) / 2, 1, h * 0.48)
        g.moveTo(x, h / 2 - size)
        g.lineTo(x, h / 2 + size)
      }
      g.stroke()
      if (playing) raf = requestAnimationFrame(() => draw(g))
    }
    draw(ctx)
    return () => cancelAnimationFrame(raf)
  }, [engine, song, pattern, playing])
  return <canvas aria-hidden="true" ref={canvas} width="530" height="130" />
}

export function TransportPanel({
  engine,
  song,
  position,
  pattern,
  toggle,
  stop,
  record,
  recording,
  set,
  keyDialog,
}: {
  engine: Engine
  song: Song
  position: Position | null
  pattern: number
  toggle: () => void
  stop: () => void
  record: () => void
  recording: boolean
  set: (changes: Partial<Song>, group?: string) => void
  keyDialog: () => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const setBpm = (bpm: number) => set({ bpm: limit(Math.round(bpm), 55, 190) }, 'bpm')
  const taps = useRef<number[]>([])
  const tapTempo = () => {
    const now = performance.now()
    const last = taps.current.at(-1)
    if (last !== undefined && now - last > 1300) taps.current = []
    taps.current = [...taps.current.slice(-4), now]
    if (taps.current.length > 1) setBpm((60000 * (taps.current.length - 1)) / (now - taps.current[0]))
  }
  return (
    <section className="transport" aria-label="Transport and master controls">
      <div className="buttons">
        <button
          className="play key"
          aria-pressed={!!position}
          title="Play or stop (Space)"
          onClick={toggle}
          aria-label={position ? 'Stop playback' : 'Play'}
        >
          <Play fill="currentColor" size={23} strokeWidth={2.6} />
        </button>
        <button
          className="key"
          title="Stop and rewind (Esc)"
          aria-label="Stop and rewind"
          onClick={stop}
        >
          <Square size={19} fill="currentColor" />
        </button>
        <button
          className="key rec"
          title="Record live pad hits (R)"
          aria-label="Record live pad hits"
          aria-pressed={recording}
          onClick={record}
        >
          <Circle size={19} fill="currentColor" />
        </button>
      </div>
      <div className="monitor">
        <div className="bpm">
          <button className="tap" aria-label="Tap tempo" title="Tap to set the tempo" onClick={tapTempo}>
            BPM
          </button>
          <input
            id="bpm"
            aria-label="BPM"
            inputMode="numeric"
            value={draft ?? song.bpm}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setDraft(e.target.value.replace(/\D/g, '').slice(0, 3))}
            onBlur={() => {
              if (draft) setBpm(+draft)
              setDraft(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'ArrowUp') {
                setDraft(null)
                setBpm(song.bpm + 1)
              }
              if (e.key === 'ArrowDown') {
                setDraft(null)
                setBpm(song.bpm - 1)
              }
            }}
          />
          <div>
            <button aria-label="Increase tempo" onClick={() => setBpm(song.bpm + 1)}>
              <ChevronUp size={16} />
            </button>
            <button aria-label="Decrease tempo" onClick={() => setBpm(song.bpm - 1)}>
              <ChevronDown size={16} />
            </button>
          </div>
        </div>
        <div className="scope">
          <Scope engine={engine} song={song} pattern={pattern} playing={!!position} />
        </div>
        <button className="readout key-select" title="Change musical key" onClick={keyDialog}>
          <span>
            Key <ChevronDown size={12} />
          </span>
          {names[song.key]}
          {song.minor ? 'm' : ''}
        </button>
        <div className="readout count">
          <span>{recording ? 'REC' : 'Step'}</span>
          {letters[pattern]}.{format((position?.step ?? 0) + 1)}
        </div>
      </div>
      <div className="masters">
        <Knob
          large
          label="Swing"
          value={song.swing}
          set={(swing) => set({ swing }, 'swing')}
          reset={0}
        />
        <Knob
          large
          label="Filter"
          value={song.cutoff}
          set={(cutoff) => set({ cutoff }, 'cutoff')}
          reset={100}
        />
        <Knob
          large
          label="Master"
          value={song.master}
          set={(master) => set({ master }, 'master')}
          reset={78}
        />
      </div>
    </section>
  )
}

export function Modal({
  title,
  children,
  close,
}: {
  title: string
  children: ReactNode
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = ref.current!
    node.showModal()
    return () => node.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal-body">
        <div className="modal-title">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={close} aria-label="Close">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function download(data: Blob, fileName: string) {
  const href = URL.createObjectURL(data)
  const link = document.createElement('a')
  link.href = href
  link.download = fileName.replace(/[\\/:*?"<>|]/g, '-')
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(href), 30000)
}
