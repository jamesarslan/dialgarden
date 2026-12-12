import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 5188 } })
const base = server.resolvedUrls.local[0]
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  page.setDefaultTimeout(7500)
  const faults = []
  page.on('pageerror', (err) => faults.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') faults.push(msg.text())
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const checkPressed = async (label, value) =>
    assert.equal(await button(label).getAttribute('aria-pressed'), String(value))
  await page.goto(base)
  await button('Play').waitFor()
  assert.equal(await page.evaluate(() => localStorage.length), 0)
  assert.equal(await page.locator('.pad').count(), 128)
  await checkPressed('Kick step 2', false)
  await click('Kick step 2')
  await checkPressed('Kick step 2', true)
  await click('Undo')
  await checkPressed('Kick step 2', false)
  await click('Redo')
  await checkPressed('Kick step 2', true)
  await click('Mute Kick')
  await checkPressed('Mute Kick', true)
  await click('Solo Kick')
  await checkPressed('Solo Kick', true)
  await checkPressed('Mute Kick', false)
  await click('Solo Kick')
  const dial = page.getByRole('slider', { name: 'Swing', exact: true })
  await dial.press('ArrowUp')
  assert.equal(await dial.getAttribute('aria-valuenow'), '19')
  await page.reload()
  await checkPressed('Kick step 2', true)
  assert.equal(await dial.getAttribute('aria-valuenow'), '19')
  await click('Edit steps')
  await click('Bass step 1 F1')
  await page.locator('dialog select').selectOption('7')
  await click('Close')
  await checkPressed('Bass step 1 F2', true)
  await click('Play F2')
  await click('Edit steps')
  await click('Mixer')
  await page.getByRole('slider', { name: 'Kick volume' }).press('End')
  await click('Song')
  await click('Remove bar')
  assert.equal(await page.locator('.bar').count(), 7)
  await click('Undo')
  assert.equal(await page.locator('.bar').count(), 8)
  await click('Play')
  await page.waitForFunction(() => document.querySelector('.count').textContent.endsWith('.03'))
  await page.keyboard.press('Space')
  await checkPressed('Play', false)
  await click('Sequencer')
  await click('Pattern C')
  await click('Clear pattern')
  assert.equal(await page.locator('.pad.filled').count(), 0)
  await page.keyboard.press('r')
  await page.keyboard.press('a')
  await page.keyboard.press('h')
  await page.keyboard.press('x')
  await page.keyboard.press('Escape')
  assert.ok((await page.locator('.pad.filled').count()) >= 2)
  await page.locator('.pad.filled').filter({ hasText: 'G1' }).first().waitFor()
  await click('Pattern A')
  await click('Export WAV')
  const pending = page.waitForEvent('download')
  await click('Download WAV')
  const file = await pending
  const wave = await readFile(await file.path())
  assert.equal(wave.length, 44 + 4 * Math.round((240 / 118) * 44100))
  let peak = 0,
    power = 0
  for (let i = 44; i < wave.length; i += 2) {
    const sample = wave.readInt16LE(i) / 32767
    peak = Math.max(peak, Math.abs(sample))
    power += sample ** 2
  }
  const rms = Math.sqrt((power * 2) / (wave.length - 44))
  assert.ok(peak > 0.1 && peak < 1 && rms > 0.03, `Unexpected levels: ${peak}, ${rms}`)
  console.log(`WAV exported, ${wave.length} bytes, peak ${peak.toFixed(3)}, RMS ${rms.toFixed(3)}`)
  await click('Export WAV')
  const projectDownload = page.waitForEvent('download')
  await click('Download editable project (.json)')
  const project = await readFile(await (await projectDownload).path())
  await click('Close')
  await page.locator('.picker').click()
  await click('New project')
  await page.getByLabel('Project name').fill('Browser test')
  await click('Create')
  assert.equal(await page.locator('.picker').textContent(), 'Browser test')
  assert.equal(await page.locator('.pad.filled').count(), 0)
  await page.locator('.picker').click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"name":"bad"}'),
  })
  await page.getByRole('alert').waitFor()
  await page.locator('input[type=file]').setInputFiles({
    name: 'good.json',
    mimeType: 'application/json',
    buffer: project,
  })
  await page.locator('dialog').waitFor({ state: 'hidden' })
  assert.equal(await page.locator('.picker').textContent(), 'Citrus Circuit')
  await checkPressed('Kick step 2', true)
  for (const width of [320, 390, 600, 768, 900, 1024, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    for (const mode of ['Mixer', 'Song', 'Sequencer']) {
      await click(mode)
      assert.ok(
        await page.evaluate(() => document.body.scrollWidth <= window.innerWidth),
        `Overflow at ${width}px, ${mode}`,
      )
    }
  }
  const phone = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  })
  await phone.goto(base)
  await phone.getByRole('button', { name: '09 – 16' }).tap()
  const step = phone.getByRole('button', { name: 'Kick step 10' })
  await step.tap()
  assert.equal(await step.getAttribute('aria-pressed'), 'true')
  assert.deepEqual(faults, [])
  console.log(
    'Sequencer, transport, mixer, song, export, storage, import validation and responsive interaction checks passed.',
  )
} finally {
  await browser.close()
  await server.close()
}
