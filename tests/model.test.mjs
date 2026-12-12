import test from 'node:test'
import assert from 'node:assert/strict'
import {
  audible,
  createSong,
  initialBank,
  noteName,
  randomGroove,
  readSong,
  steps,
} from '../src/model.ts'
import { encodeWav, stepLength } from '../src/engine.ts'

test('all demo songs round-trip through the public project format', () => {
  const b = initialBank()
  assert.equal(new Set(b.projects.map((p) => p.id)).size, 3)
  for (const song of b.projects) {
    const restored = readSong(JSON.parse(JSON.stringify(song)))
    assert.deepEqual(restored, song)
    assert.ok(restored.patterns.every((p) => p.every((row) => row.some(Boolean))))
  }
})

test('the generator always produces valid patterns with a downbeat', () => {
  const s = createSong('Test')
  s.patterns = s.patterns.map(() => randomGroove())
  const restored = readSong(s)
  assert.ok(restored.patterns.every((p) => p[0][0]))
})

test('invalid input cannot introduce missing patterns, bad numbers or bogus references', () => {
  const s = createSong('Test')
  for (const invalid of [
    { bpm: 0 },
    { master: -2 },
    { minor: 'false' },
    { key: 12 },
    { patterns: [] },
    { channels: [null] },
    { chain: [0, 4] },
    { chain: Array(33).fill(0) },
    { name: '  ' },
  ]) {
    assert.throws(() => readSong({ ...s, ...invalid }))
  }
  s.patterns[1][5][7] = { velocity: 127, degree: 2 }
  assert.throws(() => readSong(s))
})

test('mute wins, solo suppresses other channels, multiple solos can sound together', () => {
  const s = createSong('Test')
  s.channels[1].solo = true
  assert.ok(!audible(s, 0) && audible(s, 1))
  s.channels[0].solo = true
  assert.ok(audible(s, 0) && audible(s, 1))
  s.channels[1].mute = true
  assert.ok(!audible(s, 1))
})

test('scale degrees cover lower octaves and transpose all melodic channels', () => {
  const s = createSong('Test')
  assert.equal(noteName(s, 6, 0), 'F3')
  assert.equal(noteName(s, 6, -7), 'F2')
  assert.equal(noteName(s, 6, 2), 'G♯3')
  s.minor = false
  assert.equal(noteName(s, 6, 2), 'A3')
  s.channels[6].tune = 12
  assert.equal(noteName(s, 6, 2), 'A4')
})

test('swing changes the offbeat but preserves bar duration at every tempo', () => {
  for (const bpm of [55, 118, 190]) {
    for (const swing of [0, 44, 100]) {
      const song = { bpm, swing }
      const duration = steps.reduce((sum, step) => sum + stepLength(song, step), 0)
      assert.ok(Math.abs(duration - 240 / bpm) < 1e-10)
      if (swing) assert.ok(stepLength(song, 0) > stepLength(song, 1))
    }
  }
})

test('stereo PCM encoder clamps hot samples and interleaves signed little-endian pairs', () => {
  const wav = Buffer.from(encodeWav([new Float32Array([0.5, 1.4]), new Float32Array([0, -2])], 44100))
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE')
  assert.equal(wav.readUInt32LE(24), 44100)
  assert.equal(wav.readUInt16LE(22), 2)
  assert.equal(wav.readUInt16LE(34), 16)
  assert.equal(wav.readUInt32LE(40), 8)
  assert.equal(wav.length, 52)
  assert.deepEqual(
    [44, 46, 48, 50].map((i) => wav.readInt16LE(i)),
    [16383, 0, 32767, -32767],
  )
})
