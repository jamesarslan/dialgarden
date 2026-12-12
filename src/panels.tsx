import { useRef, useState, type CSSProperties } from 'react'
import { ArrowDownToLine, ArrowLeft, ArrowRight, Plus, Trash2 } from 'lucide-react'
import {
  audible,
  letters,
  noteName,
  performanceKeys,
  steps,
  tracks,
  type Cell,
  type Channel,
  type Song,
} from './model.ts'
import { accent, format, Knob, Voice } from './controls.tsx'
import type { Position } from './engine.ts'

export type ChangeVoice = (i: number, patch: Partial<Channel>, group?: string) => void
type Hit = (i: number, degree?: number) => void
type RackProps = { song: Song; voice: ChangeVoice; hit: Hit; selected: number }
type Edit = (i: number, step: number) => void

// Pointer presses should sound immediately. Keyboard and assistive clicks have no pointerdown.
const trigger = (play: () => void) => ({
  onPointerDown: (event: React.PointerEvent) => {
    if (event.button === 0) play()
  },
  onClick: (event: React.MouseEvent) => {
    if (event.detail === 0) play()
  },
})

function Switches({ song, voice, i }: Pick<RackProps, 'song' | 'voice'> & { i: number }) {
  const c = song.channels[i]
  return (
    <div className="mute-solo">
      <button
        aria-pressed={c.mute}
        aria-label={`Mute ${tracks[i].name}`}
        title="Mute"
        onClick={() => voice(i, { mute: !c.mute, solo: false })}
      >
        M
      </button>
      <button
        aria-pressed={c.solo}
        aria-label={`Solo ${tracks[i].name}`}
        title="Solo"
        onClick={() => voice(i, { solo: !c.solo, mute: false })}
      >
        S
      </button>
    </div>
  )
}

export function Sequencer({
  song,
  voice,
  selected,
  pattern,
  hit,
  paint,
  edit,
  inspecting,
  position,
  page,
}: RackProps & {
  pattern: number
  position: Position | null
  inspecting: boolean
  paint: (i: number, step: number, insert: boolean, group?: string) => void
  edit: Edit
  page: number
}) {
  const stroke = useRef<{ group: string; insert: boolean; pending: boolean; seen: Set<string> } | null>(
    null,
  )
  const click = (i: number, step: number, inspect: boolean) => {
    if (inspect || inspecting) edit(i, step)
    else paint(i, step, !song.patterns[pattern][i][step])
  }
  return (
    <div className={`sequence page-${page}`}>
      <div className="seq-row indices">
        <span className="rack-label">Voice</span>
        {steps.map((step) => (
          <div key={step} data-col={step} className={`index ${position?.step === step ? 'now' : ''}`}>
            <i />
            {format(step + 1)}
          </div>
        ))}
      </div>
      {tracks.map(({ name, key }, i) => (
        <div
          key={name}
          style={accent(i)}
          className={`seq-row ${selected === i ? 'selected' : ''} ${audible(song, i) ? '' : 'muted'}`}
        >
          <div className="row-label">
            <button
              className="voice"
              title={`Play and edit ${name} (${key})`}
              {...trigger(() => hit(i))}
            >
              <span>
                <Voice i={i} />
              </span>
              {name}
            </button>
            <Switches i={i} song={song} voice={voice} />
          </div>
          {song.patterns[pattern][i].map((cell, step) => {
            const pitchLabel = cell && i >= 5 ? noteName(song, i, cell.degree) : ''
            return (
              <button
                key={step}
                data-col={step}
                data-voice={i}
                aria-pressed={!!cell}
                aria-label={`${name} step ${step + 1} ${pitchLabel}`}
                title={`${name} · ${step + 1}${cell ? ' · ' + pitchLabel + ' ' + cell.velocity + '%' : ''} — Shift+click to edit`}
                className={`pad ${cell ? 'filled' : ''} ${step === position?.step ? 'now' : ''}`}
                onClick={(e) => {
                  if (!e.detail) click(i, step, e.shiftKey)
                }}
                onContextMenu={(e) => {
                  e.preventDefault()
                  edit(i, step)
                }}
                onPointerDown={(e) => {
                  if (e.button !== 0 || !e.isPrimary) return
                  if (e.shiftKey || inspecting) return edit(i, step)
                  e.currentTarget.setPointerCapture(e.pointerId)
                  const group = 'paint' + e.timeStamp
                  const pending = e.pointerType === 'touch'
                  stroke.current = { group, insert: !cell, pending, seen: new Set([`${i}.${step}`]) }
                  if (!pending) paint(i, step, !cell, group)
                }}
                onPointerUp={(e) => {
                  const drag = stroke.current
                  if (drag?.pending && e.currentTarget.hasPointerCapture(e.pointerId))
                    paint(i, step, drag.insert, drag.group)
                }}
                onLostPointerCapture={() => {
                  stroke.current = null
                }}
                onPointerMove={(e) => {
                  const drag = stroke.current
                  if (!drag || !e.currentTarget.hasPointerCapture(e.pointerId)) return
                  const el = document
                    .elementFromPoint(e.clientX, e.clientY)
                    ?.closest<HTMLElement>('.pad')
                  if (!el) return
                  const row = Number(el.dataset.voice),
                    col = Number(el.dataset.col)
                  const id = `${row}.${col}`
                  if (drag.seen.has(id)) return
                  if (drag.pending) {
                    // Let vertical touch gestures scroll without writing accidental notes.
                    if (row !== i) return
                    drag.pending = false
                    paint(i, step, drag.insert, drag.group)
                  }
                  drag.seen.add(id)
                  paint(row, col, drag.insert, drag.group)
                }}
              >
                {pitchLabel || <i style={{ opacity: cell ? cell.velocity / 100 : 0 }} />}
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )
}

const settings = [
  { prop: 'level', label: 'Level', min: 0, max: 100, reset: 75, suffix: '%' },
  { prop: 'pan', label: 'Pan', min: -100, max: 100, reset: 0, suffix: '' },
  { prop: 'tune', label: 'Tune', min: -12, max: 12, reset: 0, suffix: ' st' },
  { prop: 'decay', label: 'Decay', min: 0, max: 100, reset: 50, suffix: '%' },
  { prop: 'tone', label: 'Tone', min: 0, max: 100, reset: 50, suffix: '%' },
  { prop: 'delay', label: 'Delay', min: 0, max: 100, reset: 0, suffix: '%' },
  { prop: 'reverb', label: 'Reverb', min: 0, max: 100, reset: 0, suffix: '%' },
] as const
function Encoder({
  index,
  i,
  song,
  voice,
}: { index: number; i: number } & Pick<RackProps, 'song' | 'voice'>) {
  const { prop, ...params } = settings[index]
  return (
    <Knob
      {...params}
      context={tracks[i].name}
      value={song.channels[i][prop]}
      set={(v) => voice(i, { [prop]: v }, prop + i)}
    />
  )
}

export function ChannelStrip({ song, voice, selected: i, hit }: RackProps) {
  const track = tracks[i]
  return (
    <section className="channel" aria-label="Voice controls" style={accent(i)}>
      <button
        className="large-voice"
        {...trigger(() => hit(i))}
        title={`Play ${track.name} (${track.key})`}
      >
        <span>
          <Voice i={i} />
        </span>
        <span>
          <strong>{track.name}</strong>
          <small>{track.sound}</small>
        </span>
        <kbd>{track.key}</kbd>
      </button>
      <div className="encoders">
        {settings.map(({ prop }, j) => (
          <Encoder key={prop} index={j} i={i} song={song} voice={voice} />
        ))}
      </div>
      {i < 5 ? (
        <div className="speaker" aria-hidden="true" />
      ) : (
        <div className="keyboard" role="group" aria-label="Play notes">
          {performanceKeys.map((key, degree) => {
            const note = noteName(song, i, degree)
            return (
              <button
                key={key}
                className="key"
                {...trigger(() => hit(i, degree))}
                title={`Play ${note} (${key})`}
                aria-label={`Play ${note}`}
              >
                {note}
                <span>{key}</span>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}

export function Mixer({ song, voice, hit, selected }: RackProps) {
  return (
    <section aria-label="Mixer" className="mixer">
      {song.channels.map((c, i) => (
        <div style={accent(i)} className={`strip ${i === selected ? 'highlight' : ''}`} key={i}>
          <button className="mix-play" title={`Play ${tracks[i].name}`} {...trigger(() => hit(i))}>
            <Voice i={i} />
            {tracks[i].name}
          </button>
          <Encoder index={1} i={i} song={song} voice={voice} />
          <div className="fader">
            <input
              aria-label={tracks[i].name + ' volume'}
              type="range"
              min="0"
              max="100"
              value={c.level}
              style={{ '--level': c.level + '%' } as CSSProperties}
              onChange={(e) => voice(i, { level: +e.target.value }, 'fader' + i)}
            />
          </div>
          <output>{c.level}%</output>
          <Switches i={i} song={song} voice={voice} />
        </div>
      ))}
    </section>
  )
}

export function Arranger({
  song,
  change,
  position,
}: {
  song: Song
  change: (chain: number[]) => void
  position: Position | null
}) {
  const [cursor, setCursor] = useState(0)
  const selected = Math.min(cursor, song.chain.length - 1)
  const move = (inc: number) => {
    const next = song.chain.slice()
    const to = selected + inc
    ;[next[selected], next[to]] = [next[to], next[selected]]
    setCursor(to)
    change(next)
  }
  return (
    <section className="arranger" aria-label="Song arrangement">
      <div className="arranger-title">
        <div>
          <h2>Song order</h2>
          <p>
            {song.chain.length} bars · {((song.chain.length * 240) / song.bpm).toFixed(1)} seconds ·
            loops on playback
          </p>
        </div>
        <div className="actions">
          <button
            className="icon-btn"
            title="Move left"
            aria-label="Move bar left"
            onClick={() => move(-1)}
            disabled={selected === 0}
          >
            <ArrowLeft />
          </button>
          <button
            className="icon-btn"
            title="Move right"
            aria-label="Move bar right"
            onClick={() => move(1)}
            disabled={selected === song.chain.length - 1}
          >
            <ArrowRight />
          </button>
          <button
            className="icon-btn"
            title="Remove bar"
            aria-label="Remove bar"
            disabled={song.chain.length === 1}
            onClick={() => change(song.chain.filter((_, j) => j !== selected))}
          >
            <Trash2 />
          </button>
        </div>
      </div>
      <div className="bars">
        {song.chain.map((part, j) => (
          <button
            key={j}
            onClick={() => setCursor(j)}
            aria-label={`Bar ${j + 1}, pattern ${letters[part]}`}
            className={`bar ${j === position?.bar ? 'current' : ''}`}
            aria-pressed={j === selected}
          >
            <small>{format(j + 1)}</small>
            {letters[part]}
            <svg className="bar-preview" aria-hidden="true" viewBox="0 0 96 48">
              {song.patterns[part].map((row, i) => (
                <g key={i} fill={tracks[i].color}>
                  {row.map(
                    (cell, step) =>
                      cell && (
                        <rect
                          key={step}
                          x={step * 6}
                          y={i * 6}
                          width={5}
                          height={5}
                          rx={1}
                          opacity={audible(song, i) ? 1 : 0.3}
                        />
                      ),
                  )}
                </g>
              ))}
              {j === position?.bar && (
                <rect x={position.step * 6} y={0} width={5} height={48} fill="white" opacity=".65" />
              )}
            </svg>
          </button>
        ))}
      </div>
      <div className="pattern-tools">
        <span>Add bar</span>
        {letters.map((letter, j) => (
          <button
            className="key"
            key={letter}
            disabled={song.chain.length >= 32}
            onClick={() => {
              change([...song.chain, j])
              setCursor(song.chain.length)
            }}
          >
            <Plus size={14} />
            {letter}
          </button>
        ))}
      </div>
      <div className="pattern-tools">
        <span>Set bar {format(selected + 1)}</span>
        {letters.map((letter, j) => (
          <button
            className="key"
            key={letter}
            aria-pressed={song.chain[selected] === j}
            onClick={() => change(song.chain.map((p, index) => (index === selected ? j : p)))}
          >
            <ArrowDownToLine size={14} />
            {letter}
          </button>
        ))}
      </div>
    </section>
  )
}

export function StepEditor({
  i,
  step,
  song,
  cell,
  change,
  play,
  remove,
}: {
  i: number
  step: number
  song: Song
  cell: Cell | null
  change: (cell: Cell) => void
  play: (cell: Cell) => void
  remove: () => void
}) {
  const current = cell ?? { degree: 0, velocity: 90 }
  return (
    <div className="step-editor" style={accent(i)}>
      <p>
        {tracks[i].sound} · Step {step + 1}
      </p>
      {i >= 5 && (
        <label>
          Note
          <select
            value={current.degree}
            onChange={(e) => {
              const next = { ...current, degree: +e.target.value }
              change(next)
              play(next)
            }}
          >
            {Array.from({ length: 22 }, (_, j) => j - 7).map((d) => (
              <option value={d} key={d}>
                {noteName(song, i, d)}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Velocity <b>{current.velocity}%</b>
        <input
          type="range"
          min={1}
          max={100}
          value={current.velocity}
          onChange={(e) => change({ ...current, velocity: +e.target.value })}
        />
      </label>
      <div className="action-row">
        <button className="secondary" disabled={!cell} onClick={remove}>
          Remove
        </button>
        <button
          className="primary"
          onClick={() => {
            if (!cell) change(current)
            play(current)
          }}
        >
          <Voice i={i} />
          {cell ? 'Preview' : 'Add note'}
        </button>
      </div>
    </div>
  )
}
