/**
 * Host-side tests for @local/dsh-mac-power. They mount the plugin against a
 * minimal fake Cordis context and drive the registered routes — GET routes as
 * Fetch resources, POST routes as node:http handlers — so state parsing,
 * fencing, validation and temporary-awake paths run without DSH.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { apply } from '../index.js'

// Keep the lid-shade setting out of the real Application Support directory.
const settingsDir = mkdtempSync(path.join(tmpdir(), 'dsh-mac-power-test-'))
process.env.DSH_MAC_POWER_DIR = settingsDir

const routes = new Map()
const disposers = []
/** @type {number | undefined} */
let rejection

const ctx = {
  effect(fn) {
    const disposer = fn()
    if (typeof disposer === 'function') disposers.push(disposer)
    return disposer
  },
  webServer: {
    register(spec) {
      routes.set(spec.path, spec)
      return () => routes.delete(spec.path)
    },
  },
  connection: {
    requestRejection() {
      return rejection
    },
  },
}

apply(ctx)

/**
 * Call one route the way the web server would: resources receive a Fetch
 * Request, handlers receive node:http request and response objects.
 * @param {string} path - route path.
 * @param {{ method?: string, body?: unknown, headers?: Record<string, string> }} [options] - call inputs.
 * @returns {Promise<{ status: number, body: any }>} the answer.
 */
const call = async (path, options = {}) => {
  const route = routes.get(path)
  assert.ok(route !== undefined, `route ${path} is registered`)
  if (route.resource !== undefined) {
    const init =
      options.method === 'POST'
        ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(options.body) }
        : undefined
    const response = await route.resource(new Request(`http://127.0.0.1:57068${path}`, init))
    return { status: response.status, body: await response.json().catch(() => null) }
  }

  const encoded = options.body === undefined ? undefined : Buffer.from(JSON.stringify(options.body))
  const req = {
    method: options.method ?? 'GET',
    headers: options.headers ?? {},
    url: path,
    async *[Symbol.asyncIterator]() {
      if (encoded !== undefined) yield encoded
    },
  }
  const res = {
    statusCode: 200,
    headers: {},
    headersSent: false,
    chunks: [],
    writeHead(status, headers) {
      this.statusCode = status
      this.headersSent = true
      Object.assign(this.headers, headers ?? {})
      return this
    },
    end(chunk) {
      if (chunk !== undefined) this.chunks.push(String(chunk))
    },
    destroy() {},
  }
  await route.handler(req, res)
  const text = res.chunks.join('')
  let body = null
  try {
    body = JSON.parse(text)
  } catch {
    body = null
  }
  return { status: res.statusCode, body }
}

// State route reports real pmset values.
const state = await call('/dsh-mac-power/state')
assert.equal(state.status, 200)
assert.equal(state.body.ok, true)
assert.equal(typeof state.body.state.ac.sleep, 'number')
assert.equal(typeof state.body.state.ac.displaysleep, 'number')
assert.ok([0, 1].includes(state.body.state.disablesleep))
assert.equal(typeof state.body.state.helper, 'boolean')
assert.equal(typeof state.body.state.shade, 'boolean')
assert.equal(state.body.state.temp, null)

// The same host/origin fence as built-in routes applies to every route.
rejection = 403
assert.equal((await call('/dsh-mac-power/state')).status, 403)
assert.equal((await call('/dsh-mac-power/apply', { method: 'POST', body: { changes: { displaysleep: 5 } } })).status, 403)
rejection = undefined

// Mutating routes are POST-only; GET is answered 405 before any privileged work.
const wrongMethod = await call('/dsh-mac-power/apply')
assert.equal(wrongMethod.status, 405)
assert.equal(wrongMethod.body.code, 'method')

// Without the helper, apply refuses and names the missing authorization.
const noHelper = await call('/dsh-mac-power/apply', { method: 'POST', body: { changes: { displaysleep: 5 } } })
assert.equal(noHelper.body.ok, false)
assert.ok(['helper', 'invalid'].includes(noHelper.body.code))

// Baseline action validation happens before any privileged work.
const badBaseline = await call('/dsh-mac-power/baseline', { method: 'POST', body: { action: 'nope' } })
assert.equal(badBaseline.body.ok, false)
assert.equal(badBaseline.body.code, 'invalid')

// The lid-shade switch persists to the watcher's config file.
const shadeOff = await call('/dsh-mac-power/shade', { method: 'POST', body: { enabled: false } })
assert.equal(shadeOff.body.ok, true, JSON.stringify(shadeOff.body))
assert.equal(shadeOff.body.state.shade, false)
assert.equal(readFileSync(path.join(settingsDir, 'config'), 'utf8').trim(), 'shade=off')
const shadeOn = await call('/dsh-mac-power/shade', { method: 'POST', body: { enabled: true } })
assert.equal(shadeOn.body.state.shade, true)
const shadeBad = await call('/dsh-mac-power/shade', { method: 'POST', body: { enabled: 'yes' } })
assert.equal(shadeBad.body.code, 'invalid')

// Temporary awake starts and cancels caffeinate; invalid durations are refused.
const tooLong = await call('/dsh-mac-power/temp', { method: 'POST', body: { minutes: 9999 } })
assert.equal(tooLong.body.code, 'invalid')
const started = await call('/dsh-mac-power/temp', { method: 'POST', body: { minutes: 1 } })
assert.equal(started.body.ok, true)
assert.equal(started.body.state.temp.minutes, 1)
assert.ok(started.body.state.temp.remainingMs > 0)
const cancelled = await call('/dsh-mac-power/temp', { method: 'POST', body: { minutes: 0 } })
assert.equal(cancelled.body.state.temp, null)

// Unloading stops any remaining caffeinate process and removes every route.
for (const dispose of disposers.reverse()) dispose()
assert.equal(routes.size, 0, 'every route is disposed')
for (const path of ['/dsh-mac-power/state', '/dsh-mac-power/apply', '/dsh-mac-power/setup']) {
  assert.equal(routes.has(path), false)
}

rmSync(settingsDir, { recursive: true, force: true })

console.log('dsh-mac-power host tests passed')
