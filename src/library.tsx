import { useState } from 'react'
import { Check, Copy, Download, FileUp, LoaderCircle, Pencil, Plus, Trash2 } from 'lucide-react'
import {
  createSong,
  initialBank,
  letters,
  names,
  readSong,
  tracks,
  uniqueId,
  type Bank,
  type Song,
} from './model.ts'
import { renderWav } from './engine.ts'
import { Modal, download } from './controls.tsx'
import { hosted } from './vault.ts'

export function Library({
  bank,
  apply,
  close,
}: {
  bank: Bank
  apply: (next: Bank, dismiss?: boolean) => void
  close: () => void
}) {
  const [edit, setEdit] = useState<{ id?: string; value: string } | null>(null)
  const [remove, setRemove] = useState<string | null>(null)
  const [error, setError] = useState('')
  const add = (songs: Song[]) => {
    apply({ ...bank, projects: [...songs, ...bank.projects], current: songs[0].id }, true)
  }
  async function restore(file: File) {
    try {
      if (file.size > 4_000_000) throw new Error()
      const obj = JSON.parse(await file.text())
      const songs = Array.isArray(obj?.projects) ? obj.projects.map(readSong) : [readSong(obj)]
      if (!songs.length || songs.length > 128) throw new Error()
      add(songs.map((s: Song) => ({ ...s, id: uniqueId() })))
    } catch {
      setError('Choose a Dialgarden project or backup under 4 MB, with up to 128 songs.')
    }
  }
  return (
    <Modal title="Projects" close={close}>
      <p>
        Changes save automatically {hosted ? 'on your server' : 'in this browser'}. Download a backup to
        take your music with you.
      </p>
      <div className="action-row">
        <button
          className="primary"
          onClick={() => {
            setEdit({ value: '' })
            setRemove(null)
          }}
        >
          <Plus />
          New project
        </button>
        <label className="secondary file">
          <FileUp />
          Import
          <input
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void restore(file)
              e.target.value = ''
            }}
          />
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      {edit && (
        <form
          className="rename"
          onSubmit={(e) => {
            e.preventDefault()
            const name = edit.value.trim()
            if (!name) return
            if (!edit.id) add([createSong(name)])
            else
              apply({
                ...bank,
                projects: bank.projects.map((p) => (p.id === edit.id ? { ...p, name } : p)),
              })
            setEdit(null)
          }}
        >
          <input
            autoFocus
            aria-label="Project name"
            required
            maxLength={48}
            placeholder="Project name"
            value={edit.value}
            onChange={(e) => setEdit({ ...edit, value: e.target.value })}
          />
          <button className="primary" disabled={!edit.value.trim()}>
            {edit.id ? 'Rename' : 'Create'}
          </button>
        </form>
      )}
      <div className="project-list">
        {bank.projects.map((p, index) => (
          <div key={p.id} className="project">
            <button className="project-name" onClick={() => apply({ ...bank, current: p.id }, true)}>
              <span className="disc" style={{ backgroundColor: tracks[(index * 3) % 8].color }} />
              <span>
                <b>{p.name}</b>
                <small>
                  {p.bpm} BPM · {names[p.key]} {p.minor ? 'minor' : 'major'} · {p.chain.length} bars
                </small>
              </span>
              {bank.current === p.id && <Check size={16} />}
            </button>
            {remove === p.id ? (
              <>
                <button
                  className="danger"
                  onClick={() => {
                    const projects = bank.projects.filter((s) => s.id !== p.id)
                    apply({
                      ...bank,
                      projects,
                      current: bank.current === p.id ? projects[0].id : bank.current,
                    })
                    setRemove(null)
                  }}
                >
                  Delete?
                </button>
                <button className="text-btn" onClick={() => setRemove(null)}>
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button
                  className="icon-btn"
                  title="Rename"
                  aria-label={`Rename ${p.name}`}
                  onClick={() => setEdit({ id: p.id, value: p.name })}
                >
                  <Pencil />
                </button>
                <button
                  className="icon-btn"
                  title="Duplicate"
                  aria-label={`Duplicate ${p.name}`}
                  onClick={() => add([{ ...p, name: p.name.slice(0, 41) + ' (copy)', id: uniqueId() }])}
                >
                  <Copy />
                </button>
                <button
                  className="icon-btn"
                  title="Delete"
                  aria-label={`Delete ${p.name}`}
                  disabled={bank.projects.length === 1}
                  onClick={() => {
                    setRemove(p.id)
                    setEdit(null)
                  }}
                >
                  <Trash2 />
                </button>
              </>
            )}
          </div>
        ))}
      </div>
      <div className="action-row">
        <button
          className="text-btn"
          onClick={() =>
            download(
              new Blob([JSON.stringify(bank)], { type: 'application/json' }),
              'dialgarden-backup.json',
            )
          }
        >
          <Download />
          Back up all
        </button>
        <button className="text-btn" onClick={() => add(initialBank().projects)}>
          Add fresh demos
        </button>
      </div>
    </Modal>
  )
}

export function Bounce({
  song,
  pattern,
  arranged,
  close,
}: {
  song: Song
  pattern: number
  arranged: boolean
  close: () => void
}) {
  const [all, setAll] = useState(arranged)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [repeats, setRepeats] = useState(1)
  const bars = all ? song.chain : Array(repeats).fill(pattern)
  async function save() {
    setBusy(true)
    setError(false)
    try {
      const file = await renderWav(song, bars)
      download(file, `${song.name} - ${all ? 'Song' : letters[pattern]} ${song.bpm}bpm.wav`)
      close()
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Export audio"
      close={() => {
        if (!busy) close()
      }}
    >
      <p>
        {song.name} · {song.bpm} BPM · 16-bit stereo WAV at 44.1 kHz
      </p>
      <div className="action-row source">
        <button className="secondary" disabled={busy} aria-pressed={!all} onClick={() => setAll(false)}>
          Pattern {letters[pattern]}
        </button>
        <button className="secondary" disabled={busy} aria-pressed={all} onClick={() => setAll(true)}>
          Full song
        </button>
      </div>
      {!all && (
        <label className="select-line">
          Repeats
          <select value={repeats} disabled={busy} onChange={(e) => setRepeats(+e.target.value)}>
            {[1, 2, 4, 8, 16].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      )}
      <p>
        {bars.length} {bars.length === 1 ? 'bar' : 'bars'} ·{' '}
        {((bars.length * 240) / song.bpm).toFixed(2)} seconds. The loop includes your effects, mute and
        solo settings.
      </p>
      {error && (
        <p role="alert">
          Couldn’t render this take. Try a shorter loop or a browser with offline audio support.
        </p>
      )}
      <button className="primary full" disabled={busy} onClick={save}>
        {busy ? (
          <>
            <LoaderCircle className="spin" />
            Rendering…
          </>
        ) : (
          <>
            <Download />
            Download WAV
          </>
        )}
      </button>
      <button
        className="text-btn full"
        disabled={busy}
        onClick={() =>
          download(new Blob([JSON.stringify(song)], { type: 'application/json' }), song.name + '.json')
        }
      >
        Download editable project (.json)
      </button>
    </Modal>
  )
}

export function Help({ close }: { close: () => void }) {
  return (
    <Modal title="Playing Dialgarden" close={close}>
      <div className="help">
        <p>
          Choose a project at the top. Press play to loop a pattern, or open Song to chain up to 32 bars.
          Each step is a sixteenth note.
        </p>
        <p>
          Drag across pads to draw or erase. Shift-click or right-click a pad to change velocity or
          pitch. On touchscreens, switch on the pencil first.
        </p>
        <p>
          Tap BPM in rhythm or type a tempo. Tap a voice to hear it and open its controls. Drag knobs
          vertically, double-click to reset, or use the arrow keys. M mutes a voice and S solos it.
        </p>
        <p>
          Record starts playback and layers your live hits onto the current step. Press record again to
          disarm.
        </p>
        <dl>
          <dt>Play / stop</dt>
          <dd>
            <kbd>Space</kbd>
          </dd>
          <dt>Record</dt>
          <dd>
            <kbd>R</kbd>
          </dd>
          <dt>Play voices</dt>
          <dd>
            <kbd>A S D F G H J K</kbd>
          </dd>
          <dt>Play bass, keys or lead</dt>
          <dd>
            <kbd>Z X C V B N M ,</kbd>
          </dd>
          <dt>Switch pattern</dt>
          <dd>
            <kbd>1 2 3 4</kbd>
          </dd>
          <dt>Undo / redo</dt>
          <dd>
            <kbd>Ctrl</kbd> + <kbd>Z</kbd> / <kbd>Y</kbd>
          </dd>
          <dt>Show this guide</dt>
          <dd>
            <kbd>?</kbd>
          </dd>
        </dl>
      </div>
    </Modal>
  )
}
