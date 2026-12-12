export type Cell = { degree: number; velocity: number }
export type Pattern = (Cell | null)[][]
export type Channel = {
  level: number
  pan: number
  tune: number
  decay: number
  tone: number
  delay: number
  reverb: number
  mute: boolean
  solo: boolean
}
export type Song = {
  id: string
  name: string
  bpm: number
  swing: number
  cutoff: number
  master: number
  key: number
  minor: boolean
  channels: Channel[]
  patterns: Pattern[]
  chain: number[]
}
export type Bank = { version: 1; current: string; projects: Song[] }

export const tracks = [
  { name: 'Kick', color: '#fc6837', sound: 'Sine drop', key: 'A', base: 24 },
  { name: 'Snare', color: '#ff9575', sound: 'Wire snap', key: 'S', base: 42 },
  { name: 'Clap', color: '#ffbc45', sound: 'Hand stack', key: 'D', base: 48 },
  { name: 'Hi-hat', color: '#f5dd62', sound: 'Metal noise', key: 'F', base: 70 },
  { name: 'Perc', color: '#b3d97d', sound: 'Wood block', key: 'G', base: 60 },
  { name: 'Bass', color: '#5ccab4', sound: 'Sub pulse', key: 'H', base: 24 },
  { name: 'Keys', color: '#7eb7fa', sound: 'Velvet triad', key: 'J', base: 48 },
  { name: 'Lead', color: '#b2a1ed', sound: 'Glass pluck', key: 'K', base: 60 },
]
export const names = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
export const letters = ['A', 'B', 'C', 'D']
export const performanceKeys = ['Z', 'X', 'C', 'V', 'B', 'N', 'M', ',']
export const steps = [...Array(16).keys()]
export const uniqueId = () =>
  [...crypto.getRandomValues(new Uint32Array(4))].map((v) => v.toString(16)).join('-')
export const limit = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
export const audible = (song: Song, i: number) =>
  !song.channels[i].mute && (!song.channels.some((c) => c.solo) || song.channels[i].solo)
export function pitch(song: Song, track: number, degree: number) {
  const scale = song.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]
  return (
    tracks[track].base +
    song.key +
    song.channels[track].tune +
    scale[(degree + 7) % 7] +
    12 * Math.floor(degree / 7)
  )
}
export function noteName(song: Song, i: number, degree: number) {
  const n = pitch(song, i, degree)
  return names[n % 12] + (Math.floor(n / 12) - 1)
}
export function blankPattern(): Pattern {
  return tracks.map(() => steps.map(() => null))
}
export function createSong(name: string): Song {
  return {
    id: uniqueId(),
    name,
    bpm: 112,
    swing: 15,
    key: 5,
    minor: true,
    master: 78,
    cutoff: 94,
    chain: [0],
    channels: tracks.map((_, i) => ({
      level: [94, 68, 51, 56, 49, 80, 58, 60][i],
      pan: [0, -6, 12, 21, -32, 0, -12, 12][i],
      decay: [63, 47, 28, 29, 46, 61, 58, 42][i],
      tone: [53, 65, 53, 74, 65, 42, 55, 60][i],
      delay: [0, 2, 3, 2, 20, 0, 22, 38][i],
      reverb: [0, 20, 21, 14, 25, 0, 36, 40][i],
      tune: 0,
      mute: false,
      solo: false,
    })),
    patterns: letters.map(() => blankPattern()),
  }
}

function groove(rows: number[][], bass: number[], keys: number[], lead: number[]): Pattern {
  const pattern = blankPattern()
  rows.forEach((row, i) => {
    row.forEach((beat, j) => {
      const degree = i < 5 ? 0 : [bass, keys, lead][i - 5][j]
      const velocity = beat % 4 === 1 ? 100 : beat % 2 === 0 ? 63 : 84
      pattern[i][beat - 1] = { degree, velocity }
    })
  })
  return pattern
}

function demo(n: number) {
  const song = createSong(['Citrus Circuit', 'Velvet Transit', 'Pocket Disco'][n])
  song.bpm = [118, 86, 126][n]
  song.swing = [18, 42, 7][n]
  song.key = [5, 2, 7][n]
  song.minor = n !== 2
  song.chain = [0, 1, 0, 2, 0, 1, 2, 3]
  song.patterns = letters.map((_, bar) => {
    const fill = bar === 3
    const response = bar === 1 || fill
    const root = [
      [0, -2, -1, -3],
      [0, -3, -2, -1],
      [0, -3, -2, -1],
    ][n][bar]
    if (n === 0)
      return groove(
        [
          fill ? [1, 5, 9, 12, 15] : [1, 5, 9, 13],
          fill ? [5, 12, 13, 14, 16] : [5, 13],
          response ? [5, 11, 13] : [5, 13, 16],
          [3, 4, 7, 9, 11, 12, 15],
          response ? [2, 7, 8, 14] : [2, 8, 11, 14],
          [1, 4, 7, 9, 12, 15],
          [3, 7, 11, 14],
          response ? [2, 4, 8, 11, 14, 16] : [1, 6, 8, 12, 15],
        ],
        [root, root + 7, root, root, root + 4, root + 7],
        [root, root, root, root],
        response ? [7, 4, 2, 3, 2, 0] : [4, 7, 9, 7, 2],
      )
    if (n === 1)
      return groove(
        [
          response ? [1, 4, 8, 11] : [1, 8, 11, 16],
          fill ? [5, 12, 13, 15] : [5, 13],
          [13],
          [1, 3, 5, 7, 8, 9, 11, 13, 15],
          response ? [4, 10, 12] : [7, 12],
          [1, 7, 11, 14],
          [1, 8, 12],
          response ? [3, 6, 8, 11] : [1, 4, 7, 15],
        ],
        [root, root + 4, root + 7, root],
        [root, root, root],
        response ? [4, 2, 1, 0] : [7, 6, 4, 2],
      )
    return groove(
      [
        [1, 5, 9, 13],
        fill ? [5, 9, 11, 13, 15, 16] : [5, 13],
        [5, 13],
        [3, 7, 11, 15, 16],
        response ? [1, 4, 11] : [2, 5, 12, 16],
        [1, 3, 4, 7, 9, 11, 12, 15],
        [3, 6, 7, 11, 15],
        response ? [1, 3, 5, 8, 11, 14] : [2, 4, 7, 9, 12, 15],
      ],
      [root, root + 7, root + 4, root, root, root + 7, root + 4, root],
      [root, root, root, root, root],
      response ? [9, 8, 7, 4, 2, 0] : [0, 2, 4, 7, 9, 8],
    )
  })
  return song
}
export function initialBank(): Bank {
  const projects = [0, 1, 2].map(demo)
  return { version: 1, current: projects[0].id, projects }
}

// Copy only the supported fields, even for malformed or untrusted imports.
export function readSong(input: unknown): Song {
  if (!input || typeof input !== 'object') throw new Error('Invalid song')
  const s = input as Song
  const verify = (valid: boolean) => {
    if (!valid) throw new Error('Invalid song')
  }
  const num = (v: number, min = 0, max = 100) => {
    verify(Number.isInteger(v) && v >= min && v <= max)
    return v
  }
  const bool = (v: boolean) => {
    verify(typeof v === 'boolean')
    return v
  }
  verify(typeof s.name === 'string' && !!s.name.trim() && s.name.length <= 48)
  verify(typeof s.id === 'string' && s.id.length > 0 && s.id.length <= 64)
  verify(Array.isArray(s.channels) && s.channels.length === tracks.length)
  verify(Array.isArray(s.patterns) && s.patterns.length === letters.length)
  verify(Array.isArray(s.chain) && s.chain.length >= 1 && s.chain.length <= 32)
  return {
    name: s.name.trim(),
    id: s.id,
    bpm: num(s.bpm, 55, 190),
    swing: num(s.swing),
    cutoff: num(s.cutoff),
    master: num(s.master),
    key: num(s.key, 0, 11),
    minor: bool(s.minor),
    chain: s.chain.map((v) => num(v, 0, 3)),
    channels: s.channels.map((c) => ({
      level: num(c.level),
      pan: num(c.pan, -100, 100),
      tune: num(c.tune, -12, 12),
      decay: num(c.decay),
      tone: num(c.tone),
      delay: num(c.delay),
      reverb: num(c.reverb),
      mute: bool(c.mute),
      solo: bool(c.solo),
    })),
    patterns: s.patterns.map((p) => {
      verify(Array.isArray(p) && p.length === tracks.length)
      return p.map((row) => {
        verify(Array.isArray(row) && row.length === 16)
        return row.map((c) =>
          c === null ? null : { degree: num(c.degree, -7, 14), velocity: num(c.velocity, 1, 100) },
        )
      })
    }),
  }
}
export function randomGroove(): Pattern {
  return tracks.map((_, i) =>
    steps.map((step) => {
      const probability = [
        step % 4 === 0 ? 1 : 0.1,
        step % 8 === 4 ? 1 : 0.03,
        step % 8 === 4 ? 0.68 : 0.08,
        step % 2 === 0 ? 0.82 : 0.19,
        0.25,
        step % 4 === 0 ? 0.77 : 0.25,
        0.22,
        0.29,
      ][i]
      return Math.random() < probability
        ? {
            degree: i <= 4 ? 0 : i === 6 ? 0 : [0, 0, 2, 4, 7][Math.floor(Math.random() * 5)],
            velocity: Math.round(63 + 37 * Math.random()),
          }
        : null
    }),
  )
}
