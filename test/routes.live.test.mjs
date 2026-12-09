/**
 * Live route test for @local/dsh-mac-power. Mounts the plugin and drives the
 * real Host routes against the real privileged helper, so the whole chain
 * (browser payload → Host validation → sudo helper → pmset → state) is
 * exercised. Requires the one-time authorization and must run unsandboxed:
 *
 *   node test/routes.live.test.mjs
 *
 * The test restores the exact starting state before it finishes.
 */
import assert from 'node:assert/strict'
import { apply } from '../index.js'

const routes = new Map()
const disposers = []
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
  connection: { requestRejection: () => undefined },
}

apply(ctx)

/**
 * Call one route as the web server would: resources get a Fetch Request,
 * handlers get node:http request/response objects.
 * @param {string} path - route path.
 * @param {{ method?: string, body?: unknown }} [options] - call inputs.
 * @returns {Promise<{ status: number, body: any }>} the answer.
 */
const call = async (path, options = {}) => {
  const route = routes.get(path)
  assert.ok(route !== undefined, `route ${path} is registered`)
  if (route.resource !== undefined) {
    const response = await route.resource(new Request(`http://127.0.0.1:57068${path}`))
    return { status: response.status, body: await response.json().catch(() => null) }
  }
  const encoded = options.body === undefined ? undefined : Buffer.from(JSON.stringify(options.body))
  const req = {
    method: options.method ?? 'GET',
    headers: { 'content-type': 'application/json' },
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

const post = (path, body) => call(path, { method: 'POST', body })

const initial = (await call('/dsh-mac-power/state')).body.state
assert.equal(initial.helper, true, 'helper is installed')

const applied = await post('/dsh-mac-power/apply', { changes: { displaysleep: 5 } })
assert.equal(applied.body.ok, true, JSON.stringify(applied.body))
assert.equal(applied.body.state.ac.displaysleep, 5)
assert.equal(applied.body.state.hasPrevious, true)

const undone = await post('/dsh-mac-power/undo', {})
assert.equal(undone.body.ok, true, JSON.stringify(undone.body))
assert.equal(undone.body.state.ac.displaysleep, initial.ac.displaysleep)

const invalid = await post('/dsh-mac-power/apply', { changes: { bogus: 1 } })
assert.equal(invalid.body.code, 'invalid')

const baselineBad = await post('/dsh-mac-power/baseline', { action: 'nope' })
assert.equal(baselineBad.body.code, 'invalid')

// Put the machine back exactly as it started, through the same route.
const restored = await post('/dsh-mac-power/apply', {
  changes: { sleep: initial.ac.sleep, displaysleep: initial.ac.displaysleep, disablesleep: initial.disablesleep },
})
assert.equal(restored.body.ok, true, JSON.stringify(restored.body))
assert.equal(restored.body.state.ac.sleep, initial.ac.sleep)
assert.equal(restored.body.state.ac.displaysleep, initial.ac.displaysleep)
assert.equal(restored.body.state.disablesleep, initial.disablesleep)

for (const dispose of disposers.reverse()) dispose()
console.log('dsh-mac-power live route test passed')
