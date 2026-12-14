import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const streaming = new Set(['services/ai/userAiChat.ts', 'services/ai/byokChat.ts'])

/**
 * Strip JS/TS/HTML comments (preserving line count so line numbers remain exact).
 * Optionally also mask string literals so code-pattern rules don't false-positive on text.
 */
export function stripCommentsAndStrings(source, { maskStrings = false } = {}) {
  let out = ''
  let i = 0
  const n = source.length
  while (i < n) {
    const ch = source[i]
    const next = source[i + 1]
    // HTML comment <!-- ... -->
    if (ch === '<' && source.slice(i, i + 4) === '<!--') {
      const end = source.indexOf('-->', i + 4)
      const stop = end === -1 ? n : end + 3
      out += source.slice(i, stop).replace(/[^\n]/g, ' ')
      i = stop
      continue
    }
    // Block comment /* ... */
    if (ch === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2)
      const stop = end === -1 ? n : end + 2
      out += source.slice(i, stop).replace(/[^\n]/g, ' ')
      i = stop
      continue
    }
    // Line comment // ...
    if (ch === '/' && next === '/') {
      const end = source.indexOf('\n', i + 2)
      const stop = end === -1 ? n : end
      out += ' '.repeat(stop - i)
      i = stop
      continue
    }
    // String / template literals
    if (ch === '\'' || ch === '"' || ch === '`') {
      const quote = ch
      let j = i + 1
      while (j < n) {
        if (source[j] === '\\') {
          j += 2
          continue
        }
        if (source[j] === quote) {
          j++
          break
        }
        j++
      }
      const literal = source.slice(i, j)
      out += maskStrings
        ? quote + literal.slice(1, -1).replace(/[^\n]/g, ' ') + (literal.endsWith(quote) ? quote : '')
        : literal
      i = j
      continue
    }
    out += ch
    i++
  }
  return out
}

function lineNumberAt(text, index) {
  let line = 1
  for (let i = 0; i < index; i++) {
    if (text.charCodeAt(i) === 10) line++
  }
  return line
}

function findMatches(text, regex) {
  const results = []
  const flags = regex.flags.includes('g') ? regex.flags : `${regex.flags}g`
  const re = new RegExp(regex.source, flags)
  let m
  while ((m = re.exec(text)) !== null) {
    results.push({ index: m.index, text: m[0] })
    if (m[0].length === 0) re.lastIndex++
  }
  return results
}

/**
 * Inspect a single source file and return an array of `{ file, line, rule, message }`.
 */
export function checkFileContent(relPath, content) {
  const violations = []
  const noComments = stripCommentsAndStrings(content, { maskStrings: false })
  const codeOnly = stripCommentsAndStrings(content, { maskStrings: true })

  // Rule 1: Error notifications must use notifyError (supports multiline & dynamic notify calls; ignores comments, strings & non-notify objects)
  if (relPath !== 'composables/useNotify.ts') {
    const notifyCallRe = /(?:\bNotify\s*\.\s*create|\$q\s*\.\s*notify)\s*\(([\s\S]*?)\)/g
    let m
    while ((m = notifyCallRe.exec(codeOnly)) !== null) {
      const rawCall = noComments.slice(m.index, m.index + m[0].length)
      if (/\btype\s*:\s*[^,}\n]*['"]negative['"]/.test(rawCall)) {
        violations.push({
          file: `src/${relPath}`,
          line: lineNumberAt(codeOnly, m.index),
          rule: 'notify-error',
          message: '错误通知使用 notifyError'
        })
      }
    }
  }

  // Rule 2: Locale storage keys must be imported from utils/locale
  if (relPath !== 'utils/locale.ts') {
    for (const m of findMatches(noComments, /['"]app-locale(?:-pending-sync)?['"]/g)) {
      violations.push({
        file: `src/${relPath}`,
        line: lineNumberAt(noComments, m.index),
        rule: 'locale-key',
        message: '语言存储键统一从 utils/locale 导入'
      })
    }
  }

  // Rule 3: friendlyMessage deprecated in favor of utils/feedback.errorMessage
  for (const m of findMatches(codeOnly, /\bfriendlyMessage\b/g)) {
    violations.push({
      file: `src/${relPath}`,
      line: lineNumberAt(codeOnly, m.index),
      rule: 'friendly-message',
      message: '统一使用 utils/feedback.errorMessage'
    })
  }

  // Rule 4: Avoid native window.confirm / window.alert (supports multiline)
  for (const m of findMatches(codeOnly, /\bwindow\s*\.\s*(?:confirm|alert)\s*\(/g)) {
    violations.push({
      file: `src/${relPath}`,
      line: lineNumberAt(codeOnly, m.index),
      rule: 'window-dialog',
      message: '使用应用对话框或通知'
    })
  }

  // Rule 5: Regular requests must use api or localHttp (excluding streaming AI chat)
  if (!streaming.has(relPath)) {
    for (const m of findMatches(codeOnly, /(?<![.\w$])fetch\s*\(/g)) {
      violations.push({
        file: `src/${relPath}`,
        line: lineNumberAt(codeOnly, m.index),
        rule: 'raw-fetch',
        message: '普通请求使用 api 或 localHttp'
      })
    }
  }

  // Rule 6: UI errors in pages/components/composables must use errorMessage
  if (/^(pages|components|composables)\//.test(relPath)) {
    for (const m of findMatches(codeOnly, /\.\s*response\s*\??\.\s*data\s*\??\.\s*message\b/g)) {
      violations.push({
        file: `src/${relPath}`,
        line: lineNumberAt(codeOnly, m.index),
        rule: 'raw-response-message',
        message: '界面错误统一使用 errorMessage'
      })
    }
  }

  return violations
}

export function checkConsistency({ srcDir = 'src' } = {}) {
  const allViolations = []
  function walk(dir = '') {
    for (const entry of readdirSync(join(srcDir, dir), { withFileTypes: true })) {
      const relPath = join(dir, entry.name).replaceAll('\\', '/')
      if (entry.isDirectory()) {
        if (entry.name !== '__tests__') walk(relPath)
        continue
      }
      if (!/\.(ts|js|vue)$/.test(relPath) || /\.(test|spec)\./.test(relPath)) continue
      const content = readFileSync(join(srcDir, relPath), 'utf8')
      allViolations.push(...checkFileContent(relPath, content))
    }
  }
  walk()
  return allViolations
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const violations = checkConsistency({ srcDir: 'src' })
  for (const v of violations) {
    console.error(`${v.file}:${v.line} ${v.message}`)
  }
  console.log(`GUI 一致性检查发现 ${violations.length} 处违规`)
  if (violations.length > 0) process.exitCode = 1
}
