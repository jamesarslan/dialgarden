import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  AudioLines,
  ChevronDown,
  Copy,
  Dices,
  Download,
  Eraser,
  GalleryHorizontalEnd,
  Grid2x2,
  Keyboard,
  Pencil,
  Redo2,
  SlidersVertical,
  Undo2,
} from 'lucide-react'
import '@fontsource-variable/space-grotesk/index.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import '@fontsource/barlow-condensed/latin-700.css'
import './style.css'
import { loadState, saveState, hosted } from './vault.ts'
import {
  blankPattern,
  initialBank,
  letters,
  names,
  performanceKeys,
  randomGroove,
  readSong,
  tracks,
  type Bank,
  type Cell,
  type Pattern,
  type Song,
} from './model.ts'
import { Engine, type Position, type Transport } from './engine.ts'
import { Modal, TransportPanel } from './controls.tsx'
import { Arranger, ChannelStrip, Mixer, Sequencer, StepEditor, type ChangeVoice } from './panels.tsx'
import { Bounce, Help, Library } from './library.tsx'

const views = ['Sequencer', 'Mixer', 'Song'] as const
const icons = [Grid2x2, SlidersVertical, GalleryHorizontalEnd]
type View = (typeof views)[number]
type Panel = 'key' | 'copy' | 'step' | 'help' | 'library' | 'export'
const current = (b: Bank) => b.projects.find((p) => p.id === b.current)!

function App({ initial }: { initial: Bank }) {
  const [bank, setBank] = useState(initial)
  const [view, setView] = useState<View>('Sequencer')
  const [page, setPage] = useState(0)
  const [selected, select] = useState(0)
  const [pattern, setPattern] = useState(0)
  const [position, setPosition] = useState<Position | null>(null)
  const [recording, setRecording] = useState(false)
  const [inspect, setInspect] = useState(false)
  const [editing, setEditing] = useState(0)
  const [panel, open] = useState<Panel | null>(null)
  const [message, setMessage] = useState('')
  const timeout = useRef(0)
  const history = useRef({ past: [] as Song[], future: [] as Song[], group: '', last: 0 })
  const song = current(bank)
  const transport = useRef<Transport>({ song, pattern, arranged: false })
  const [engine] = useState(() => new Engine(() => transport.current, setPosition))
  const arranged = view === 'Song'
  const displayPattern = arranged ? (position?.pattern ?? song.chain[0]) : pattern
  const close = () => open(null)
  const notify = (text: string) => {
    clearTimeout(timeout.current)
    setMessage(text)
    timeout.current = window.setTimeout(() => setMessage(''), 2300)
  }
  useEffect(() => {
    // Opening a demo or reading an existing library should never claim a server revision.
    if (bank !== initial) saveState(bank)
  }, [bank, initial])
  useEffect(
    () => () => {
      engine.stop()
      clearTimeout(timeout.current)
    },
    [engine],
  )

  function replace(next: Song) {
    transport.current.song = next
    engine.sync(next)
    setBank((old) => ({ ...old, projects: old.projects.map((p) => (p.id === next.id ? next : p)) }))
  }
  function change(patch: Partial<Song>, group?: string) {
    const prev = transport.current.song
    const h = history.current
    if (!group || h.group !== group || performance.now() - h.last > 650) {
      h.past = [...h.past.slice(-63), prev]
    }
    h.group = group ?? ''
    h.last = performance.now()
    h.future = []
    replace({ ...prev, ...patch })
  }
  function undo(redo = false) {
    const h = history.current
    const next = (redo ? h.future : h.past).pop()
    if (!next) return
    ;(redo ? h.past : h.future).push(transport.current.song)
    h.group = ''
    replace(next)
    notify(redo ? 'Redone' : 'Undone')
  }
  function stop() {
    engine.stop()
    setPosition(null)
    setRecording(false)
  }
  function start() {
    try {
      engine.start()
      setPosition({ pattern: displayPattern, bar: 0, step: 0 })
    } catch {
      notify('Audio unavailable in this browser')
    }
  }
  const toggle = () => (position ? stop() : start())
  function record() {
    if (!position) start()
    setRecording(!recording)
    notify(recording ? 'Recording off' : 'Recording live hits · A S D F G H J K')
  }
  function navigate(next: View) {
    const isSong = next === 'Song'
    transport.current.arranged = isSong
    if (isSong !== arranged && position) engine.start()
    setView(next)
    setInspect(false)
  }
  function choose(index: number) {
    transport.current.pattern = index
    setPattern(index)
    if (arranged) navigate('Sequencer')
  }
  function apply(next: Bank, dismiss = false) {
    if (dismiss) close()
    const changedProject = next.current !== bank.current
    if (changedProject) {
      stop()
      select(0)
      setPattern(0)
      setView('Sequencer')
      setPage(0)
      setInspect(false)
    }
    history.current = { past: [], future: [], group: '', last: 0 }
    transport.current = {
      song: current(next),
      pattern: changedProject ? 0 : pattern,
      arranged: !changedProject && arranged,
    }
    setBank(next)
  }
  const voice: ChangeVoice = (i, update, group) => {
    const channels = transport.current.song.channels.map((c, j) => (i === j ? { ...c, ...update } : c))
    change({ channels }, group)
  }

  function replacePattern(index: number, next: Pattern, group?: string) {
    const patterns = transport.current.song.patterns.map((p, j) => (index === j ? next : p))
    change({ patterns }, group)
  }
  function setCell(i: number, step: number, cell: Cell | null, group?: string, index = pattern) {
    const next = transport.current.song.patterns[index].map((row, j) =>
      i === j ? row.map((c, k) => (k === step ? cell : c)) : row,
    )
    replacePattern(index, next, group)
  }
  function preview(i: number, cell: Cell) {
    try {
      engine.audition(i, cell)
    } catch {
      notify('Audio unavailable in this browser')
    }
  }
  function hit(i: number, degree = 0) {
    select(i)
    const cell = { degree, velocity: 95 }
    preview(i, cell)
    if (recording && position) setCell(i, position.step, cell, 'record', position.pattern)
  }
  function paint(i: number, step: number, insert: boolean, group?: string) {
    select(i)
    if (insert === !!transport.current.song.patterns[pattern][i][step]) return
    const cell = insert ? { degree: 0, velocity: 90 } : null
    setCell(i, step, cell, group)
    if (!position && cell) preview(i, cell)
  }
  function edit(i: number, step: number) {
    select(i)
    setEditing(step)
    open('step')
  }
  useEffect(() => {
    function shortcuts(e: KeyboardEvent) {
      if (panel || e.repeat || e.altKey || (e.target as HTMLElement)?.matches('input,select,textarea'))
        return
      const key = e.key.toUpperCase()
      if (e.ctrlKey || e.metaKey) {
        if (key !== 'Z' && key !== 'Y') return
        undo(key === 'Y' || e.shiftKey)
      } else if (e.code === 'Space') toggle()
      else if (key === 'ESCAPE') stop()
      else if (key === 'R') record()
      else if (key === '?') open('help')
      else if (/^[1-4]$/.test(key)) choose(+key - 1)
      else if (selected >= 5 && performanceKeys.includes(key))
        hit(selected, performanceKeys.indexOf(key))
      else {
        const i = tracks.findIndex((t) => t.key === key)
        if (i === -1) return
        hit(i)
      }
      e.preventDefault()
    }
    window.addEventListener('keydown', shortcuts)
    return () => window.removeEventListener('keydown', shortcuts)
  })
  const rack = { song, voice, selected, hit }
  return (
    <main>
      <header>
        <div className="brand">
          <img src="./dial.svg" alt="" width="43" height="43" />
          <h1>Dialgarden</h1>
          <span>DG–16</span>
        </div>
        <button className="picker" onClick={() => open('library')} title="Projects, import and backup">
          <span className="disc" />
          <b>{song.name}</b>
          <ChevronDown size={16} />
        </button>
        <div className="actions header-actions">
          <button
            className="icon-btn"
            title="Keyboard and help (?)"
            aria-label="Keyboard and help"
            onClick={() => open('help')}
          >
            <Keyboard />
          </button>
          <button className="primary" onClick={() => open('export')}>
            <Download />
            Export WAV
          </button>
        </div>
      </header>
      <div className="machine">
        <i className="screw" />
        <i className="screw" />
        <i className="screw" />
        <i className="screw" />
        <TransportPanel
          {...{ engine, song, position, pattern: displayPattern, toggle, stop, record, recording }}
          set={change}
          keyDialog={() => open('key')}
        />
        <div className="work">
          <div className="toolbar">
            <nav aria-label="Workspace">
              {views.map((v, j) => {
                const Icon = icons[j]
                return (
                  <button key={v} aria-pressed={view === v} onClick={() => navigate(v)}>
                    <Icon />
                    {v}
                  </button>
                )
              })}
            </nav>
            <div className="patterns">
              <span className="rack-label">Pattern</span>
              {letters.map((letter, j) => (
                <button
                  key={letter}
                  aria-pressed={displayPattern === j}
                  title={`Pattern ${letter} (${j + 1})`}
                  aria-label={`Pattern ${letter}`}
                  onClick={() => choose(j)}
                >
                  {letter}
                </button>
              ))}
              <button
                className="icon-btn"
                title="Copy pattern"
                aria-label="Copy pattern"
                onClick={() => open('copy')}
              >
                <Copy />
              </button>
            </div>
            <div className="actions tools">
              <button
                className="icon-btn"
                aria-label="Undo"
                title="Undo (Ctrl+Z)"
                disabled={!history.current.past.length}
                onClick={() => undo()}
              >
                <Undo2 />
              </button>
              <button
                className="icon-btn"
                aria-label="Redo"
                title="Redo (Ctrl+Y)"
                disabled={!history.current.future.length}
                onClick={() => undo(true)}
              >
                <Redo2 />
              </button>
              {view === 'Sequencer' && (
                <>
                  <span className="divider" />
                  <button
                    className="icon-btn"
                    aria-label="Edit steps"
                    title="Edit pitch and velocity"
                    aria-pressed={inspect}
                    onClick={() => setInspect(!inspect)}
                  >
                    <Pencil />
                  </button>
                  <button
                    className="icon-btn"
                    aria-label="Randomize pattern"
                    title="Generate a beat"
                    onClick={() => {
                      replacePattern(pattern, randomGroove())
                      notify(`New groove on ${letters[pattern]} · Undo with Ctrl+Z`)
                    }}
                  >
                    <Dices />
                  </button>
                  <button
                    className="icon-btn"
                    aria-label="Clear pattern"
                    title="Clear pattern"
                    onClick={() => {
                      replacePattern(pattern, blankPattern())
                      notify(`Pattern ${letters[pattern]} cleared · Undo with Ctrl+Z`)
                    }}
                  >
                    <Eraser />
                  </button>
                </>
              )}
            </div>
          </div>
          {view === 'Sequencer' && (
            <>
              <div className="pager">
                {[0, 1].map((n) => (
                  <button
                    key={n}
                    aria-pressed={page === n}
                    className={position && Math.floor(position.step / 8) === n ? 'current' : ''}
                    onClick={() => setPage(n)}
                  >
                    {n === 0 ? '01 – 08' : '09 – 16'}
                  </button>
                ))}
              </div>
              {inspect && (
                <div className="tip">
                  Tap a pad to edit pitch and velocity.
                  <button onClick={() => setInspect(false)}>Done</button>
                </div>
              )}
              <Sequencer {...rack} {...{ pattern, position, edit, paint, page }} inspecting={inspect} />
            </>
          )}
          {view === 'Mixer' && <Mixer {...rack} />}
          {arranged && (
            <Arranger song={song} change={(chain) => change({ chain })} position={position} />
          )}
        </div>
        <ChannelStrip {...rack} />
      </div>
      <footer>
        <span className="status">
          <i />
          {hosted ? 'Server autosave' : 'Browser autosave'}
        </span>
        <button onClick={() => open('help')}>
          <Keyboard size={16} /> <span>Space to play · Shift-click a step to edit</span>
          <strong>Shortcuts</strong>
        </button>
        <span>
          <AudioLines size={17} /> Stereo groovebox
        </span>
      </footer>
      <div role="status" className={message ? 'toast visible' : 'toast'}>
        {message}
      </div>
      {panel === 'library' && <Library {...{ bank, apply, close }} />}
      {panel === 'export' && <Bounce {...{ song, arranged, close }} pattern={displayPattern} />}
      {panel === 'help' && <Help close={close} />}
      {panel === 'step' && (
        <Modal title={tracks[selected].name} close={close}>
          <StepEditor
            i={selected}
            step={editing}
            song={song}
            cell={song.patterns[pattern][selected][editing]}
            change={(cell) => setCell(selected, editing, cell, `edit.${pattern}.${selected}.${editing}`)}
            play={(cell) => preview(selected, cell)}
            remove={() => {
              setCell(selected, editing, null)
              close()
            }}
          />
        </Modal>
      )}
      {panel === 'key' && (
        <Modal title="Musical key" close={close}>
          <p>Transpose the bass, keys and lead together.</p>
          <div className="note-picker">
            {names.map((name, j) => (
              <button
                key={name}
                className="key"
                aria-pressed={song.key === j}
                onClick={() => change({ key: j })}
              >
                {name}
              </button>
            ))}
          </div>
          <div className="action-row source">
            <button
              className="secondary"
              aria-pressed={song.minor}
              onClick={() => change({ minor: true })}
            >
              Minor
            </button>
            <button
              className="secondary"
              aria-pressed={!song.minor}
              onClick={() => change({ minor: false })}
            >
              Major
            </button>
          </div>
        </Modal>
      )}
      {panel === 'copy' && (
        <Modal title={`Copy pattern ${letters[displayPattern]}`} close={close}>
          <p>Choose the pattern to overwrite. Undo will restore it.</p>
          <div className="action-row source">
            {letters.map((letter, j) => (
              <button
                key={letter}
                disabled={j === displayPattern}
                className="secondary"
                onClick={() => {
                  replacePattern(j, song.patterns[displayPattern])
                  choose(j)
                  close()
                  notify(`Copied to pattern ${letter}`)
                }}
              >
                {letter}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </main>
  )
}

async function startApp() {
  const root = createRoot(document.querySelector('#root')!)
  const bank = await loadState(initialBank())
  try {
    if (bank.version !== 1 || !Array.isArray(bank.projects) || !current(bank)) throw new Error()
    const projects = bank.projects.map(readSong)
    if (new Set(projects.map((p) => p.id)).size !== projects.length) throw new Error()
    root.render(<App initial={{ ...bank, projects }} />)
  } catch {
    root.render(
      <main>
        <h1>Couldn’t open this project library.</h1>
        <p>Saving has been paused to protect your original data.</p>
      </main>,
    )
  }
}
void startApp()
