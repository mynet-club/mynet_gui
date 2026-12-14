import { describe, it, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, chmodSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const CHECK_TYPES = path.join(HERE, 'check-types.js')
const tempDirs = []

function makeTempDir(prefix) {
  const dir = mkdtempSync(path.join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

function runWithFakeNpx(scriptBody, baselineContent) {
  const binDir = makeTempDir('mynet-fake-npx-')
  const baseDir = makeTempDir('mynet-fake-base-')
  const npxPath = path.join(binDir, 'npx')
  writeFileSync(npxPath, `#!/bin/sh\n${scriptBody}\n`, 'utf8')
  chmodSync(npxPath, 0o755)

  const baselinePath = path.join(baseDir, 'baseline.json')
  if (baselineContent !== undefined) {
    writeFileSync(baselinePath, baselineContent, 'utf8')
  }

  return spawnSync(process.execPath, [CHECK_TYPES], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${binDir}:${process.env.PATH || ''}`,
      TYPECHECK_BASELINE_FILE: baselinePath
    }
  })
}

after(() => {
  for (const d of tempDirs) {
    rmSync(d, { recursive: true, force: true })
  }
})

describe('check-types.js (Q01)', () => {
  it('passes with valid zero baseline and exit 0', () => {
    const res = runWithFakeNpx('exit 0', JSON.stringify({ total: 0, files: {} }))
    assert.equal(res.status, 0, res.stderr || res.stdout)
  })

  it('fails on one new error under zero baseline', () => {
    const res = runWithFakeNpx(
      "echo 'src/foo.ts(1,1): error TS2322: bad'; exit 2",
      JSON.stringify({ total: 0, files: {} })
    )
    assert.notEqual(res.status, 0)
    assert.match(res.stderr, /棘轮涨了 1 条/)
  })

  it('fails when baseline file is missing', () => {
    const res = runWithFakeNpx('exit 0', undefined)
    assert.notEqual(res.status, 0)
    assert.match(res.stderr, /缺基线文件/)
  })

  it('fails when baseline total disagrees with file counts or JSON is corrupted', () => {
    const mismatch = runWithFakeNpx('exit 0', JSON.stringify({ total: 2, files: { 'a.ts': 1 } }))
    assert.notEqual(mismatch.status, 0)
    assert.match(mismatch.stderr, /不一致/)

    const corrupt = runWithFakeNpx('exit 0', '{not valid json')
    assert.notEqual(corrupt.status, 0)
    assert.match(corrupt.stderr, /JSON 解析失败/)
  })

  it('fails when compiler exits non-zero with unparseable output', () => {
    const res = runWithFakeNpx(
      "echo 'Fatal crash: out of memory' >&2; exit 2",
      JSON.stringify({ total: 0, files: {} })
    )
    assert.notEqual(res.status, 0)
    assert.match(res.stderr, /一行 `error TS` 都没解析到/)
  })
})
