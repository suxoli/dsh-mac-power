/**
 * Contract tests for @local/dsh-mac-power. They need no DSH runtime: they
 * exercise the privileged helper's read-only paths and check the static
 * contracts the Client and the bundle manifest must satisfy.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const read = (name) => readFileSync(path.join(root, name), 'utf8')

const helper = path.join(root, 'bin', 'macpower')
const status = JSON.parse(execFileSync('/bin/bash', [helper, 'status'], { encoding: 'utf8' }))
assert.equal(status.ok, true, 'helper status succeeds')
for (const section of ['ac', 'battery']) {
  for (const key of ['sleep', 'displaysleep', 'disksleep', 'powernap', 'womp', 'tcpkeepalive', 'standby', 'ttyskeepawake']) {
    assert.equal(typeof status[section][key], 'number', `${section}.${key} is numeric`)
  }
}
assert.ok([0, 1].includes(status.disablesleep), 'disablesleep is 0 or 1')

const dry = execFileSync('/bin/bash', [helper, 'apply', '--dry-run', '--sleep', '0', '--displaysleep', '5', '--disablesleep', '1'], {
  encoding: 'utf8',
})
assert.match(dry, /pmset -c sleep 0 displaysleep 5/)
assert.match(dry, /pmset -b sleep 0 displaysleep 5/)
assert.match(dry, /pmset -a disablesleep 1/)

assert.throws(
  () => execFileSync('/bin/bash', [helper, 'apply', '--sleep', '999'], { encoding: 'utf8', stdio: 'pipe' }),
  'out-of-range value is rejected',
)
assert.throws(
  () => execFileSync('/bin/bash', [helper, 'apply', '--hibernate', '1'], { encoding: 'utf8', stdio: 'pipe' }),
  'unknown key is rejected',
)

const client = read('client.js')
assert.match(client, /id: 'dsh-mac-power'/, 'client bundle id')
assert.match(client, /conversation\.session\.header\.utilities/, 'client slot')
assert.ok(!/dsh-client-ui-primitives/.test(client), 'client does not import Harness primitives')
assert.ok(!/document\.body/.test(client), 'client does not append to document.body')

const css = client.match(/const CSS = \[([\s\S]*?)\]\.join/)[1]
const withoutVars = css.replace(/var\((?:[^()]|\([^)]*\))*\)/g, '')
assert.ok(!/#[0-9a-fA-F]{3,8}|rgba?\(/.test(withoutVars), 'literal colors appear only as var() fallbacks')

const manifest = JSON.parse(read('package.json'))
assert.ok(existsSync(path.join(root, 'bin', 'macpower')))
assert.ok(manifest.files.includes('bin'))
assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-conversation'))
assert.ok(existsSync(path.join(root, manifest.dsh.bundle.patch)))

const zh = JSON.parse(read('locale/zh.json')).meta
const en = JSON.parse(read('locale/en.json')).meta
assert.ok(zh.title && en.title && zh.description && en.description, 'locale meta is complete')
assert.equal(zh.detail, 'docs/DETAIL.md')
assert.ok(existsSync(path.join(root, 'docs', 'DETAIL.md')))

console.log('dsh-mac-power contract tests passed')
