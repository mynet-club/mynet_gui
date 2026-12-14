import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkFileContent, checkConsistency } from './check-consistency.js'

let passed = 0
function test(name, fn) {
  fn()
  passed++
  console.log(`PASS: ${name}`)
}

test('Rule 1: catches multiline and dynamic negative notify calls, ignores non-notify objects and comments', () => {
  const bad = `
    $q.notify({
      message: 'oops',
      type:
        isFail ? 'negative' : 'positive'
    })
    Notify.create({
      type: 'negative',
      message: 'err'
    })
  `
  const vBad = checkFileContent('pages/Demo.vue', bad)
  assert.equal(vBad.filter(v => v.rule === 'notify-error').length, 2)

  const ok = `
    // $q.notify({ type: 'negative', message: 'commented out' })
    /* Notify.create({ type: 'negative' }) */
    const badge = { type: 'negative', label: 'decline' }
    const doc = "$q.notify({ type: 'negative' })"
  `
  const vOk = checkFileContent('pages/Demo.vue', ok)
  assert.equal(vOk.length, 0)

  // Allowlisted in composables/useNotify.ts
  assert.equal(checkFileContent('composables/useNotify.ts', `Notify.create({ type: 'negative', message })`).length, 0)
})

test('Rule 2: catches hardcoded locale keys outside utils/locale.ts, ignores comments', () => {
  const v = checkFileContent('pages/Settings.vue', `localStorage.getItem('app-locale'); localStorage.getItem("app-locale-pending-sync")`)
  assert.equal(v.filter(x => x.rule === 'locale-key').length, 2)
  assert.equal(checkFileContent('utils/locale.ts', `export const K = 'app-locale'`).length, 0)
  assert.equal(checkFileContent('pages/Settings.vue', `// 'app-locale'`).length, 0)
})

test('Rule 3: catches friendlyMessage in code, ignores strings and comments', () => {
  assert.equal(checkFileContent('pages/A.vue', `const m = friendlyMessage(err)`).filter(x => x.rule === 'friendly-message').length, 1)
  assert.equal(checkFileContent('pages/A.vue', `const s = "friendlyMessage" // friendlyMessage`).length, 0)
})

test('Rule 4: catches multiline window.confirm and window.alert, ignores strings', () => {
  const bad = `window\n  .confirm('delete?')\nwindow.alert('hi')`
  assert.equal(checkFileContent('pages/A.vue', bad).filter(x => x.rule === 'window-dialog').length, 2)
  assert.equal(checkFileContent('pages/A.vue', `const hint = "window.confirm('x')"`).length, 0)
})

test('Rule 5: catches raw fetch() outside streaming allowlist, ignores member calls and comments', () => {
  assert.equal(checkFileContent('services/foo.ts', `fetch('/api/x')`).filter(x => x.rule === 'raw-fetch').length, 1)
  assert.equal(checkFileContent('services/foo.ts', `client.fetch('/api/x')`).length, 0)
  assert.equal(checkFileContent('services/ai/userAiChat.ts', `fetch('/api/stream')`).length, 0)
})

test('Rule 6: catches multiline .response?.data?.message in pages/components/composables, allows services', () => {
  const bad = `const msg = err\n  .response?.data\n  ?.message`
  assert.equal(checkFileContent('components/X.vue', bad).filter(x => x.rule === 'raw-response-message').length, 1)
  assert.equal(checkFileContent('services/api.ts', `const msg = err.response?.data?.message`).length, 0)
})

test('Directory walk skips __tests__ and .test.ts files and reports real violations', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gui-consistency-'))
  try {
    mkdirSync(join(dir, 'pages', '__tests__'), { recursive: true })
    writeFileSync(join(dir, 'pages', '__tests__', 'ok.test.ts'), `window.alert('allowed in tests')`)
    writeFileSync(join(dir, 'pages', 'Bad.vue'), `<script setup>\nwindow.confirm('nope')\n</script>`)
    const violations = checkConsistency({ srcDir: dir })
    assert.equal(violations.length, 1)
    assert.equal(violations[0].file, 'src/pages/Bad.vue')
    assert.equal(violations[0].line, 2)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

console.log(`check-consistency.test.mjs: ${passed} tests passed`)
