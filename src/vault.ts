// The Rust server sets this flag in the HTML it serves. Static builds remain
// completely independent, even when another service exposes an /api path.
const app = 'dialgarden'
export const hosted = document.querySelector('meta[name="local-vault"]')?.getAttribute('content') === app
const key = app + ':v1'
const endpoint = './api/state'
const headers = { 'X-Vault-App': app, 'Content-Type': 'application/json' }
let revision = 0
let previous: string | undefined
let pending: string | undefined
let saving = false
let blocked = false
let backup: string | undefined

function report(problem: string) {
  let banner = document.getElementById('vault-warning')
  if (!banner) {
    banner = document.createElement('aside')
    banner.id = 'vault-warning'
    banner.setAttribute('role', 'alert')
    banner.style.cssText = 'position:fixed;inset:auto 12px 12px;z-index:2147483647;padding:15px 20px;background:#32201c;color:white;border:2px solid #ff9960;font:15px/1.5 system-ui;border-radius:10px;box-shadow:0 6px 24px #0004'
    document.body.append(banner)
  }
  banner.textContent = problem + ' '
  if (backup) {
    const link = document.createElement('button')
    link.style.cssText = 'background:white;color:#211;padding:5px 12px;border-radius:5px;cursor:pointer;font:inherit'
    link.textContent = 'Download local copy'
    link.onclick = () => {
      const url = URL.createObjectURL(new Blob([backup!], { type: 'application/json' }))
      const a = document.createElement('a')
      a.href = url
      a.download = app + '-recovery.json'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
    }
    banner.append(link)
  }
}

export async function loadState<T>(initial: T): Promise<T> {
  try {
    let source: string | null
    if (hosted) {
      const response = await fetch(endpoint, { headers, cache: 'no-store' })
      if (!response.ok) throw new Error('Unable to read database')
      revision = Number(response.headers.get('x-revision'))
      source = await response.text()
    } else {
      source = localStorage.getItem(key)
    }
    if (source && source !== 'null') {
      backup = source
      const value = JSON.parse(source)
      if (typeof value !== 'object' || value === null) throw new Error('Bad data')
      previous = JSON.stringify(value)
      return value as T
    }
    previous = JSON.stringify(initial)
  } catch {
    blocked = true
    report('Unable to read saved data. Saving is paused to protect your original. Reload to retry.')
  }
  return initial
}

async function flush() {
  if (saving || blocked) return
  saving = true
  try {
    while (pending) {
      const body = pending
      pending = undefined
      const response = await fetch(endpoint, {
        method: 'PUT', headers: { ...headers, 'X-Revision': String(revision) }, body,
      })
      if (response.status === 409) {
        blocked = true
        report('Another session saved a newer version. Download your changes, then reload.')
        break
      }
      if (!response.ok) throw new Error('Unable to save')
      revision = Number(response.headers.get('x-revision'))
    }
  } catch {
    blocked = true
    report('Server save failed. Download your changes before reloading.')
  } finally { saving = false }
}

export function saveState<T>(data: T): void {
  if (blocked && !previous) return
  const body = JSON.stringify(data)
  if (body === previous) return
  previous = backup = body
  if (blocked) return
  if (hosted) {
    pending = body
    void flush()
  } else {
    try { localStorage.setItem(key, body) }
    catch {
      blocked = true
      report('Browser storage is full or disabled. Download your changes before reloading.')
    }
  }
}

window.addEventListener('beforeunload', event => {
  if (saving || pending) { event.preventDefault(); event.returnValue = true }
})
