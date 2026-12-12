import { audible, limit, pitch, tracks, type Cell, type Song } from './model.ts'

export const stepLength = (song: Song, step: number) =>
  (15 / song.bpm) * (1 + (step % 2 === 0 ? 1 : -1) * song.swing * 0.0033)
export type Position = { step: number; pattern: number; bar: number }
export type Transport = { song: Song; pattern: number; arranged: boolean }

function gain(ctx: BaseAudioContext, value: number, output: AudioNode) {
  const node = ctx.createGain()
  node.gain.value = value
  node.connect(output)
  return node
}

function filter(ctx: BaseAudioContext, type: BiquadFilterType, freq: number, output: AudioNode) {
  const node = ctx.createBiquadFilter()
  node.type = type
  node.frequency.value = freq
  node.connect(output)
  return node
}

function texture(ctx: BaseAudioContext, impulse: boolean) {
  const length = Math.floor(ctx.sampleRate * (impulse ? 1.6 : 0.75))
  const buffer = ctx.createBuffer(impulse ? 2 : 1, length, ctx.sampleRate)
  // Seed the noise so an exported take has the same transients as the live voices.
  let seed = 13471
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch)
    for (let i = 0; i < length; i++) {
      seed = Math.imul(seed, 16807) >>> 0
      data[i] = (seed / 2147483648 - 1) * (impulse ? Math.pow(1 - i / length, 3.4) : 1)
    }
  }
  return buffer
}

// Both the scheduler and the offline renderer use this graph.
class Studio {
  ctx: BaseAudioContext
  master: GainNode
  analyser: AnalyserNode
  cutoff: BiquadFilterNode
  delay: DelayNode
  noise: AudioBuffer
  channels: { input: GainNode; pan: StereoPannerNode; echo: GainNode; room: GainNode }[]
  constructor(ctx: BaseAudioContext, song: Song) {
    this.ctx = ctx
    this.analyser = ctx.createAnalyser()
    this.analyser.fftSize = 1024
    this.analyser.connect(ctx.destination)
    this.master = gain(ctx, 0.65, this.analyser)
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -8
    limiter.ratio.value = 12
    limiter.knee.value = 7
    limiter.attack.value = 0.002
    limiter.release.value = 0.14
    limiter.connect(this.master)
    this.cutoff = filter(ctx, 'lowpass', 17000, limiter)
    this.cutoff.Q.value = -3
    this.delay = ctx.createDelay(1.5)
    this.delay.connect(filter(ctx, 'lowpass', 4000, this.cutoff))
    this.delay.connect(gain(ctx, 0.27, this.delay))
    const reverb = ctx.createConvolver()
    reverb.buffer = texture(ctx, true)
    reverb.connect(this.cutoff)
    this.noise = texture(ctx, false)
    this.channels = tracks.map(() => {
      const pan = ctx.createStereoPanner()
      pan.connect(this.cutoff)
      const input = gain(ctx, 1, pan)
      const echo = gain(ctx, 0, this.delay)
      const room = gain(ctx, 0, reverb)
      pan.connect(echo)
      pan.connect(room)
      return { input, pan, echo, room }
    })
    this.update(song, true)
  }
  update(song: Song, initial = false) {
    const set = (p: AudioParam, n: number) => {
      if (initial) p.value = n
      else p.setTargetAtTime(n, this.ctx.currentTime, 0.014)
    }
    set(this.master.gain, song.master / 100)
    set(this.delay.delayTime, 45 / song.bpm)
    set(this.cutoff.frequency, 120 * Math.pow(160, song.cutoff / 100))
    this.channels.forEach(({ input, pan, echo, room }, i) => {
      const c = song.channels[i]
      set(input.gain, audible(song, i) ? c.level / 100 : 0)
      set(pan.pan, c.pan / 100)
      set(echo.gain, c.delay / 125)
      set(room.gain, c.reverb / 120)
    })
  }
  trigger(song: Song, i: number, cell: Cell, when: number) {
    const ctx = this.ctx
    const c = song.channels[i]
    const output = this.channels[i].input
    const amp = cell.velocity / 100
    const tail = 0.25 + c.decay * 0.014
    const tone = c.tone / 100
    const tuning = Math.pow(2, c.tune / 12)
    const hz = (offset: number) => 440 * Math.pow(2, (pitch(song, i, cell.degree + offset) - 69) / 12)

    function envelope(start: number, volume: number, len: number, out: AudioNode, attack = 0.002) {
      const env = gain(ctx, 0, out)
      env.gain.setValueAtTime(0, start)
      env.gain.linearRampToValueAtTime(volume * amp, start + attack)
      env.gain.exponentialRampToValueAtTime(0.0001, start + len)
      env.gain.linearRampToValueAtTime(0, start + len + 0.004)
      return env
    }
    function osc(
      wave: OscillatorType,
      freq: number,
      vol: number,
      len: number,
      out: AudioNode = output,
      drop = 1,
      attack = 0.002,
    ) {
      const voice = ctx.createOscillator()
      voice.type = wave
      voice.frequency.setValueAtTime(freq * drop, when)
      if (drop !== 1)
        voice.frequency.exponentialRampToValueAtTime(freq, when + Math.min(0.07, len * 0.45))
      voice.connect(envelope(when, vol, len, out, attack))
      voice.start(when)
      voice.stop(when + len + 0.01)
    }
    const noise = (vol: number, len: number, freq: number, offset = 0, high = false) => {
      const voice = ctx.createBufferSource()
      voice.buffer = this.noise
      const start = when + offset
      const cutoff = Math.min(16000, freq * tuning)
      voice.connect(
        filter(ctx, high ? 'highpass' : 'bandpass', cutoff, envelope(start, vol, len, output)),
      )
      voice.start(start)
      voice.stop(start + len + 0.01)
    }
    switch (i) {
      case 0:
        osc('sine', 48 * tuning, 0.99, 0.56 * tail, output, 2.45 + tone * 2)
        noise(0.14 + tone * 0.2, 0.035, 2800)
        break
      case 1:
        osc('triangle', 182 * tuning, 0.38, 0.22 * tail, output, 1.4)
        noise(0.88, 0.33 * tail, 1150 + 3000 * tone)
        break
      case 2:
        for (const delta of [0, 0.012, 0.024]) noise(0.68, 0.043, 870 + tone * 1450, delta)
        noise(0.66, 0.41 * tail, 1350 + tone * 1000, 0.034)
        break
      case 3:
        noise(0.52, 0.18 * tail, 4000 + 5500 * tone, 0, true)
        break
      case 4:
        osc('sine', 490 * tuning, 0.4, 0.19 * tail, output, 1.2)
        osc('triangle', 1020 * tuning, 0.22 * tone, 0.125 * tail)
        break
      case 5: {
        const lp = filter(ctx, 'lowpass', 150 + 1500 * tone ** 2, output)
        osc('sine', hz(0), 0.65, 0.58 * tail, lp)
        osc('sawtooth', 2 * hz(0), 0.23, 0.4 * tail, lp)
        break
      }
      case 6: {
        const lp = filter(ctx, 'lowpass', 430 + 3800 * tone ** 2, output)
        for (const offset of [0, 2, 4]) {
          osc('triangle', hz(offset), 0.175, 0.93 * tail, lp, 1, 0.009)
          osc('sawtooth', hz(offset) * 1.004, 0.067, 0.41 * tail, lp, 1, 0.015)
        }
        break
      }
      case 7:
        osc('sine', hz(0), 0.38, 0.76 * tail)
        osc('sine', hz(0) * 2.002, 0.15 * tone, 0.46 * tail)
        osc('triangle', hz(0) * 3, 0.12 * tone, 0.21 * tail)
    }
  }
  schedule(song: Song, pattern: number, step: number, when: number) {
    song.patterns[pattern].forEach((row, i) => {
      const cell = row[step]
      if (cell && audible(song, i)) this.trigger(song, i, cell, when)
    })
  }
  close() {
    this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.008)
    setTimeout(() => {
      this.analyser.disconnect()
      this.delay.disconnect()
    }, 60)
  }
}

export class Engine {
  private ctx?: AudioContext
  private studio?: Studio
  private nextTime = 0
  private index = 0
  private timer?: number
  private events: (Position & { time: number })[] = []
  private read: () => Transport
  private display: (p: Position) => void
  constructor(read: () => Transport, display: (p: Position) => void) {
    this.read = read
    this.display = display
  }
  get analyser() {
    return this.studio?.analyser
  }
  private open() {
    if (!this.ctx) this.ctx = new AudioContext()
    if (this.ctx.state !== 'running') void this.ctx.resume()
    if (!this.studio) this.studio = new Studio(this.ctx, this.read().song)
    return this.studio
  }
  sync(song: Song) {
    this.studio?.update(song)
  }
  audition(i: number, cell: Cell) {
    const rack = this.open()
    rack.trigger(this.read().song, i, cell, rack.ctx.currentTime + 0.004)
  }
  start() {
    this.stop()
    const rack = this.open()
    this.index = 0
    this.nextTime = rack.ctx.currentTime + 0.035
    const tick = () => {
      const now = rack.ctx.currentTime
      // A background tab may wake after the scheduler missed an entire bar.
      if (this.nextTime < now) this.nextTime = now + 0.01
      while (this.nextTime < now + 0.085) {
        const { song, pattern, arranged } = this.read()
        const bar = Math.floor(this.index / 16) % (arranged ? song.chain.length : 1)
        const step = this.index % 16
        const part = arranged ? song.chain[bar] : pattern
        rack.schedule(song, part, step, this.nextTime)
        this.events.push({ bar, step, pattern: part, time: this.nextTime })
        this.nextTime += stepLength(song, step)
        this.index++
      }
      while (this.events.length && this.events[0].time <= now) this.display(this.events.shift()!)
    }
    tick()
    this.timer = window.setInterval(tick, 16)
  }
  stop() {
    window.clearInterval(this.timer)
    this.events = []
    this.studio?.close()
    this.studio = undefined
  }
}

export function encodeWav(samples: [Float32Array, Float32Array], rate: number) {
  const size = samples[0].length * 4
  const buffer = new ArrayBuffer(44 + size)
  const view = new DataView(buffer)
  const label = (offset: number, value: string) =>
    [...value].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)))
  label(0, 'RIFF')
  view.setUint32(4, size + 36, true)
  label(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 2, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 4, true)
  view.setUint16(32, 4, true)
  view.setUint16(34, 16, true)
  label(36, 'data')
  view.setUint32(40, size, true)
  for (let i = 0; i < samples[0].length; i++) {
    view.setInt16(44 + i * 4, limit(samples[0][i], -1, 1) * 32767, true)
    view.setInt16(46 + i * 4, limit(samples[1][i], -1, 1) * 32767, true)
  }
  return buffer
}

export async function renderWav(song: Song, bars: number[]) {
  const rate = 44100
  const barTime = 240 / song.bpm
  const count = Math.round(bars.length * barTime * rate)
  // Start one bar early for delay and reverb spill. Crop the warm-up from the loop.
  const offset = Math.round(barTime * rate)
  const ctx = new OfflineAudioContext(2, count + offset, rate)
  const rack = new Studio(ctx, song)
  let time = 0
  for (const pattern of [bars[bars.length - 1], ...bars]) {
    for (let step = 0; step < 16; step++) {
      rack.schedule(song, pattern, step, time)
      time += stepLength(song, step)
    }
  }
  const audio = await ctx.startRendering()
  return new Blob(
    [
      encodeWav(
        [audio.getChannelData(0).subarray(offset), audio.getChannelData(1).subarray(offset)],
        rate,
      ),
    ],
    { type: 'audio/wav' },
  )
}
