/**
 * dsh-mac-power — Host half.
 *
 * Controls this Mac's display-sleep, system-sleep and lid-closed behavior and
 * serves the JSON routes the Client panel uses:
 *
 *   GET  /dsh-mac-power/state      current settings, helper state, temp awake
 *   POST /dsh-mac-power/apply      partial pmset change, snapshots previous
 *   POST /dsh-mac-power/undo       restore the state before the last apply
 *   POST /dsh-mac-power/baseline   save/restore the user's own reference state
 *   POST /dsh-mac-power/temp       temporary caffeinate ("stay awake N min")
 *   POST /dsh-mac-power/setup      install the privileged helper (one time)
 *
 * Power settings need root. `pmset` is therefore only ever reached through a
 * small root-owned helper installed by `bin/install.sh` behind a narrow
 * sudoers NOPASSWD rule, and the helper range-checks every value itself. The
 * browser never runs shell commands; it only calls these fenced routes.
 *
 * @module dsh-mac-power
 */

import { execFile, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chmod, copyFile, mkdtemp, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'dsh-mac-power'

/** Services the plugin needs; without them it stays inactive. */
export const inject = ['webServer', 'connection']

/** Root-owned helper installed by the setup route. */
const HELPER = '/usr/local/libexec/dsh-mac-power/macpower'
/** Snapshots written by the helper. */
const STATE_DIR = '/Library/Application Support/DSHPower'
/** `pmset`, the macOS power-management tool. */
const PMSET = '/usr/bin/pmset'
/** Plugin package directory, used to locate `bin/`. */
const PACKAGE_DIR = path.dirname(fileURLToPath(import.meta.url))
/** Directory shared with the user-level lid watcher. */
const appDir = () => process.env.DSH_MAC_POWER_DIR ?? path.join(homedir(), 'Library', 'Application Support', 'DSHMacPower')
/** Path of the plain-text settings file the lid watcher reads. */
const shadeConfigPath = () => path.join(appDir(), 'config')

/**
 * Whether closing the lid should cover the screen with the black shade.
 * Missing or unreadable configuration means "on".
 * @returns {boolean} the current setting.
 */
function readShadeEnabled() {
  try {
    const text = readFileSync(shadeConfigPath(), 'utf8')
    return !/^shade=off$/m.test(text)
  } catch {
    return true
  }
}

/**
 * Persist the lid-shade setting for the user-level watcher.
 * @param {boolean} enabled - new setting.
 */
function writeShadeEnabled(enabled) {
  mkdirSync(appDir(), { recursive: true })
  writeFileSync(shadeConfigPath(), `shade=${enabled ? 'on' : 'off'}\n`)
}
/** Timeout for a helper call; pmset itself is fast. */
const HELPER_TIMEOUT_MS = 20_000
/** Timeout for the administrator prompt (the user has to type a password). */
const SETUP_TIMEOUT_MS = 5 * 60_000

/** Settings a caller may change, with their allowed range. */
const LIMITS = {
  sleep: [0, 180],
  displaysleep: [0, 180],
  disksleep: [0, 180],
  powernap: [0, 1],
  womp: [0, 1],
  tcpkeepalive: [0, 1],
  standby: [0, 1],
  ttyskeepawake: [0, 1],
  disablesleep: [0, 1],
}

/** Keys reported by `pmset -g custom` for one power source. */
const SECTION_KEYS = [
  'sleep',
  'displaysleep',
  'disksleep',
  'powernap',
  'womp',
  'tcpkeepalive',
  'standby',
  'ttyskeepawake',
]

/**
 * Run a process and always resolve.
 * @param {string} file - executable.
 * @param {string[]} args - arguments.
 * @param {{ timeout?: number }} [options] - timeout in milliseconds.
 * @returns {Promise<{ ok: boolean, stdout: string, stderr: string, code: string | undefined }>}
 */
function run(file, args, options = {}) {
  return new Promise((resolve) => {
    const done = (error, stdout, stderr) => {
      resolve({
        ok: error === null,
        stdout: String(stdout ?? ''),
        stderr: String(stderr ?? ''),
        code: error !== null && typeof error.code === 'string' ? error.code : undefined,
      })
    }
    try {
      execFile(file, args, { timeout: options.timeout ?? HELPER_TIMEOUT_MS, maxBuffer: 1 << 20 }, done)
    } catch (error) {
      // A sandboxed or missing executable can fail to spawn synchronously.
      done(error, '', messageOf(error))
    }
  })
}

/**
 * Parse `pmset -g custom` into AC and battery maps.
 * @param {string} text - pmset output.
 * @returns {{ ac: Record<string, number>, battery: Record<string, number> }}
 */
function parseCustom(text) {
  const result = { ac: {}, battery: {} }
  let section = null
  for (const line of text.split('\n')) {
    if (line.trim() === 'AC Power:') {
      section = 'ac'
      continue
    }
    if (line.trim() === 'Battery Power:') {
      section = 'battery'
      continue
    }
    if (section === null) continue
    const match = /^\s+([A-Za-z]+)\s+(\S+)\s*$/.exec(line)
    if (match === null) continue
    const value = Number(match[2])
    if (Number.isFinite(value)) result[section][match[1]] = value
  }
  return result
}

/**
 * Fill in the keys the panel expects, defaulting anything absent to 0.
 * @param {Record<string, number>} raw - one parsed section.
 * @returns {Record<string, number>}
 */
function normalizeSection(raw) {
  const section = {}
  for (const key of SECTION_KEYS) section[key] = Number.isFinite(raw[key]) ? raw[key] : 0
  return section
}

/**
 * Read the current power state. Requires no privileges.
 * @returns {Promise<object>} the state object described in the module doc.
 */
async function readState() {
  const [custom, global] = await Promise.all([run(PMSET, ['-g', 'custom']), run(PMSET, ['-g'])])
  if (!custom.ok) {
    throw new Error(`pmset could not report the current settings: ${custom.stderr.trim() || custom.code || 'unknown error'}`)
  }
  const parsed = parseCustom(custom.stdout)
  const disabled = /SleepDisabled\s+(\d+)/.exec(global.stdout)
  return {
    ts: Date.now(),
    ac: normalizeSection(parsed.ac),
    battery: normalizeSection(parsed.battery),
    disablesleep: disabled === null ? 0 : Number(disabled[1]),
    hasPrevious: existsSync(path.join(STATE_DIR, 'previous.txt')),
    hasBaseline: existsSync(path.join(STATE_DIR, 'baseline.txt')),
    helper: existsSync(HELPER),
    temp: null,
  }
}

/**
 * Validate and normalize an apply payload.
 * @param {unknown} body - parsed request body.
 * @returns {{ changes: Record<string, number> } | { error: string }} normalized changes.
 */
function validateChanges(body) {
  if (body === null || typeof body !== 'object') return { error: 'Expected a JSON object' }
  const input = /** @type {Record<string, unknown>} */ (body).changes
  if (input === null || typeof input !== 'object') return { error: 'Expected a "changes" object' }
  const changes = {}
  for (const [key, raw] of Object.entries(/** @type {Record<string, unknown>} */ (input))) {
    const limits = LIMITS[key]
    if (limits === undefined) return { error: `Unsupported setting: ${key}` }
    const value = typeof raw === 'number' ? raw : Number(raw)
    if (!Number.isInteger(value) || value < limits[0] || value > limits[1]) {
      return { error: `${key} must be an integer between ${limits[0]} and ${limits[1]}` }
    }
    changes[key] = value
  }
  if (Object.keys(changes).length === 0) return { error: 'No settings to apply' }
  return { changes }
}

/**
 * Turn helper output into an error code and message.
 * @param {{ stdout: string, stderr: string, code: string | undefined }} result - helper run.
 * @returns {{ code: string, error: string }}
 */
function helperFailure(result) {
  const text = `${result.stdout}\n${result.stderr}`.trim()
  if (result.code === 'ENOENT' || /password is required|not in the sudoers/i.test(text)) {
    return { code: 'helper', error: 'The privileged helper is not installed or not authorized. Install it from the panel.' }
  }
  try {
    const payload = JSON.parse(result.stdout.trim())
    if (payload !== null && typeof payload === 'object' && payload.ok === false) {
      return {
        code: typeof payload.code === 'string' ? payload.code : 'helper',
        error: typeof payload.error === 'string' ? payload.error : 'The helper reported a failure',
      }
    }
  } catch {
    // Fall through to the generic message.
  }
  return { code: 'helper', error: text === '' ? 'The helper failed without a message' : text }
}

/**
 * Run the privileged helper through the sudoers rule.
 * @param {string[]} args - helper arguments.
 * @returns {Promise<{ ok: true } | { ok: false, code: string, error: string }>}
 */
async function runHelper(args) {
  const result = await run('/usr/bin/sudo', ['-n', HELPER, ...args], { timeout: HELPER_TIMEOUT_MS })
  if (!result.ok) return { ok: false, ...helperFailure(result) }
  try {
    const payload = JSON.parse(result.stdout.trim())
    if (payload === null || typeof payload !== 'object' || payload.ok !== true) {
      return { ok: false, code: 'helper', error: 'The helper returned an unexpected response' }
    }
  } catch {
    return { ok: false, code: 'helper', error: 'The helper returned invalid JSON' }
  }
  return { ok: true }
}

/**
 * Best-effort removal of the administrator install staging directory.
 * @param {string} dir - temporary directory.
 * @returns {Promise<void>}
 */
async function cleanup(dir) {
  try {
    await rm(dir, { recursive: true, force: true })
  } catch {
    // Staging files are harmless if a locked file keeps the directory around.
  }
}

/**
 * The Host half: power routes plus the one-time helper install.
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 */
export function apply(ctx) {
  /** @type {{ pid: number, until: number, minutes: number } | null} */
  let temporary = null

  /** Drop the temp-awake record once caffeinate exits or its timer ends. */
  const refreshTemporary = () => {
    if (temporary === null) return null
    let alive = false
    try {
      process.kill(temporary.pid, 0)
      alive = true
    } catch {
      alive = false
    }
    if (!alive || Date.now() >= temporary.until) {
      temporary = null
      return null
    }
    return { minutes: temporary.minutes, until: temporary.until, remainingMs: temporary.until - Date.now() }
  }

  /** Stop the temporary caffeinate process, if one is running. */
  const stopTemporary = () => {
    if (temporary === null) return
    try {
      process.kill(-temporary.pid, 'SIGTERM')
    } catch {
      try {
        process.kill(temporary.pid, 'SIGTERM')
      } catch {
        // Already gone.
      }
    }
    temporary = null
  }

  /**
   * Start `caffeinate` for a bounded time. Does not touch persistent settings.
   * @param {number} minutes - duration in minutes.
   */
  const startTemporary = (minutes) => {
    stopTemporary()
    const seconds = Math.round(minutes * 60)
    const child = spawn('/usr/bin/caffeinate', ['-d', '-i', '-s', '-u', '-t', String(seconds)], {
      detached: true,
      stdio: 'ignore',
    })
    child.unref()
    temporary = { pid: child.pid ?? 0, until: Date.now() + seconds * 1000, minutes }
  }

  /** The response shape every route returns. */
  const respond = (body, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    })

  /**
   * Apply the shipped host/origin/authentication fence used by built-in routes.
   * @param {Request} request - incoming request.
   * @returns {Response | null} a rejection response, or null to continue.
   */
  const fenced = (request) => {
    const rejection = ctx.connection.requestRejection(request)
    return rejection === undefined ? null : new Response(null, { status: rejection })
  }

  /**
   * Read a JSON request body.
   * @param {Request} request - incoming request.
   * @returns {Promise<unknown>} parsed body, or `undefined` when unreadable.
   */
  const bodyOf = async (request) => {
    try {
      return JSON.parse(await request.text())
    } catch {
      return undefined
    }
  }

  /**
   * State plus the temp-awake summary, for every route that returns state.
   * @returns {Promise<object>} the full state payload.
   */
  const statePayload = async () => ({
    ...(await readState()),
    shade: readShadeEnabled(),
    temp: refreshTemporary(),
  })

  /**
   * Write one JSON response on a node:http response.
   * @param {import('node:http').ServerResponse} res - raw response.
   * @param {object} body - JSON body.
   * @param {number} [status] - HTTP status.
   */
  const sendJson = (res, body, status = 200) => {
    const payload = JSON.stringify(body)
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'content-length': Buffer.byteLength(payload),
    })
    res.end(payload)
  }

  /**
   * Apply the shared Host/Origin and authentication fence to a node request.
   * @param {import('node:http').IncomingMessage} req - raw request.
   * @param {import('node:http').ServerResponse} res - raw response.
   * @returns {boolean} true when the request was rejected and answered.
   */
  const fenceNode = (req, res) => {
    const rejection = ctx.connection.requestRejection({ headers: req.headers })
    if (rejection === undefined) return false
    res.writeHead(rejection, { 'content-length': '0' })
    res.end()
    return true
  }

  /**
   * Read a small JSON body from a node:http request.
   * @param {import('node:http').IncomingMessage} req - raw request.
   * @returns {Promise<unknown>} parsed body, or `undefined`.
   */
  const readJson = async (req) => {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > 65_536) return undefined
      chunks.push(chunk)
    }
    if (size === 0) return undefined
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
      return undefined
    }
  }

  /**
   * Answer with the fresh state, or with a state-read failure.
   * @param {import('node:http').ServerResponse} res - raw response.
   * @returns {Promise<void>}
   */
  const replyState = async (res) => {
    try {
      sendJson(res, { ok: true, state: await statePayload() })
    } catch (error) {
      sendJson(res, { ok: false, code: 'state', error: messageOf(error) })
    }
  }

  /**
   * Wrap a handler so an unexpected failure still answers JSON.
   * @param {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => Promise<void>} fn - handler body.
   * @returns {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => Promise<void>} guarded handler.
   */
  const guarded = (fn) => async (req, res) => {
    try {
      await fn(req, res)
    } catch (error) {
      if (!res.headersSent) sendJson(res, { ok: false, code: 'internal', error: messageOf(error) }, 500)
      else res.destroy(error)
    }
  }

  /**
   * Shared prologue for every mutating route: POST only, then parsed body.
   * @param {import('node:http').IncomingMessage} req - raw request.
   * @param {import('node:http').ServerResponse} res - raw response.
   * @returns {Promise<{ body: unknown } | null>} null when the request was answered.
   */
  const mutate = async (req, res) => {
    if (fenceNode(req, res)) return null
    if (req.method !== 'POST') {
      sendJson(res, { ok: false, code: 'method', error: 'POST required' }, 405)
      return null
    }
    return { body: await readJson(req) }
  }

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: '/dsh-mac-power/state',
        resource: async (request) => {
          const rejection = fenced(request)
          if (rejection !== null) return rejection
          try {
            return respond({ ok: true, state: await statePayload() })
          } catch (error) {
            return respond({ ok: false, code: 'state', error: messageOf(error) })
          }
        },
      }),
    'dsh-mac-power: state route',
  )

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: '/dsh-mac-power/apply',
        handler: guarded(async (req, res) => {
          const request = await mutate(req, res)
          if (request === null) return
          if (!existsSync(HELPER)) {
            sendJson(res, { ok: false, code: 'helper', error: 'The privileged helper is not installed yet' })
            return
          }
          const validation = validateChanges(request.body)
          if ('error' in validation) {
            sendJson(res, { ok: false, code: 'invalid', error: validation.error })
            return
          }
          const args = ['apply']
          for (const [key, value] of Object.entries(validation.changes)) args.push(`--${key}`, String(value))
          const result = await runHelper(args)
          if (!result.ok) sendJson(res, result)
          else await replyState(res)
        }),
      }),
    'dsh-mac-power: apply route',
  )

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: '/dsh-mac-power/undo',
        handler: guarded(async (req, res) => {
          if ((await mutate(req, res)) === null) return
          const result = await runHelper(['undo'])
          if (!result.ok) sendJson(res, result)
          else await replyState(res)
        }),
      }),
    'dsh-mac-power: undo route',
  )

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: '/dsh-mac-power/baseline',
        handler: guarded(async (req, res) => {
          const request = await mutate(req, res)
          if (request === null) return
          const action =
            request.body !== null && typeof request.body === 'object'
              ? /** @type {Record<string, unknown>} */ (request.body).action
              : undefined
          if (action !== 'save' && action !== 'restore') {
            sendJson(res, { ok: false, code: 'invalid', error: 'Expected action "save" or "restore"' })
            return
          }
          const result = await runHelper(['baseline', action])
          if (!result.ok) sendJson(res, result)
          else await replyState(res)
        }),
      }),
    'dsh-mac-power: baseline route',
  )

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: '/dsh-mac-power/temp',
        handler: guarded(async (req, res) => {
          const request = await mutate(req, res)
          if (request === null) return
          const minutes =
            request.body !== null && typeof request.body === 'object'
              ? Number(/** @type {Record<string, unknown>} */ (request.body).minutes)
              : Number.NaN
          if (minutes === 0) {
            stopTemporary()
          } else if (!Number.isInteger(minutes) || minutes < 1 || minutes > 480) {
            sendJson(res, { ok: false, code: 'invalid', error: 'minutes must be 0 (cancel) or an integer from 1 to 480' })
            return
          } else {
            try {
              startTemporary(minutes)
            } catch (error) {
              sendJson(res, { ok: false, code: 'spawn', error: `Could not start caffeinate: ${messageOf(error)}` })
              return
            }
          }
          await replyState(res)
        }),
      }),
    'dsh-mac-power: temporary awake route',
  )

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: '/dsh-mac-power/shade',
        handler: guarded(async (req, res) => {
          const request = await mutate(req, res)
          if (request === null) return
          const enabled =
            request.body !== null && typeof request.body === 'object'
              ? /** @type {Record<string, unknown>} */ (request.body).enabled
              : undefined
          if (typeof enabled !== 'boolean') {
            sendJson(res, { ok: false, code: 'invalid', error: 'Expected enabled: boolean' })
            return
          }
          try {
            writeShadeEnabled(enabled)
          } catch (error) {
            sendJson(res, { ok: false, code: 'settings', error: messageOf(error) })
            return
          }
          if (!enabled) {
            await run('/usr/bin/pkill', ['-f', `${appDir()}/dsh-shade`], { timeout: 5_000 })
          }
          await replyState(res)
        }),
      }),
    'dsh-mac-power: lid shade setting route',
  )

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: '/dsh-mac-power/setup',
        handler: guarded(async (req, res) => {
          if ((await mutate(req, res)) === null) return
          const result = await installHelper()
          if (!result.ok) {
            sendJson(res, result)
            return
          }
          if (result.warning !== undefined) {
            sendJson(res, { ok: true, state: await statePayload(), warning: result.warning })
          } else {
            await replyState(res)
          }
        }),
      }),
    'dsh-mac-power: setup route',
  )

  ctx.effect(
    () => () => stopTemporary(),
    'dsh-mac-power: stop caffeinate on unload',
  )

  /**
   * Copy the helper to a private staging directory and run its installer with
   * an administrator prompt. The privilege comes from macOS's own auth dialog,
   * never from a secret kept by the plugin.
   * @returns {Promise<{ ok: true } | { ok: false, code: string, error: string }>}
   */
  async function installHelper() {
    const staging = await mkdtemp(path.join(tmpdir(), 'dsh-mac-power-'))
    try {
      const helperSource = path.join(PACKAGE_DIR, 'bin', 'macpower')
      const installerSource = path.join(PACKAGE_DIR, 'bin', 'install.sh')
      if (!existsSync(helperSource) || !existsSync(installerSource)) {
        return { ok: false, code: 'package', error: 'The bundled helper files are missing from the plugin package' }
      }
      const installer = path.join(staging, 'install.sh')
      await copyFile(helperSource, path.join(staging, 'macpower'))
      await copyFile(installerSource, installer)
      await chmod(installer, 0o755)
      await chmod(path.join(staging, 'macpower'), 0o755)

      const script = `do shell script "/bin/bash " & quoted form of ${JSON.stringify(installer)} with administrator privileges`
      const result = await run('/usr/bin/osascript', ['-e', script], { timeout: SETUP_TIMEOUT_MS })
      if (!result.ok) {
        if (/cancel/i.test(result.stderr)) {
          return { ok: false, code: 'cancelled', error: 'The administrator prompt was cancelled' }
        }
        return { ok: false, code: 'setup', error: result.stderr.trim() || 'The installer failed' }
      }

      const probe = await run('/usr/bin/sudo', ['-n', HELPER, 'status'], { timeout: HELPER_TIMEOUT_MS })
      if (!probe.ok) return { ok: false, code: 'helper', error: 'The helper was installed but cannot be run without a password' }

      // The lid watcher is user-level and needs no password; install it as part
      // of the same one-time setup. A missing clang is reported as a warning.
      const agent = await run('/bin/bash', [path.join(PACKAGE_DIR, 'bin', 'install-user-agent.sh')], { timeout: 120_000 })
      if (!agent.ok) {
        return { ok: true, warning: `Lid watcher install failed: ${agent.stderr.trim() || agent.code || 'unknown error'}` }
      }
      return { ok: true }
    } finally {
      await cleanup(staging)
    }
  }
}

/**
 * Read a message out of an unknown thrown value.
 * @param {unknown} error - anything thrown.
 * @returns {string} a displayable message.
 */
function messageOf(error) {
  if (error instanceof Error) return error.message
  return String(error)
}
