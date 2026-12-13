import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const streaming = new Set(['services/ai/userAiChat.ts', 'services/ai/byokChat.ts'])
const rules = [
  [/\btype\s*:\s*['"]negative['"]/, '错误通知使用 notifyError', path => path !== 'composables/useNotify.ts'],
  [/['"]app-locale(?:-pending-sync)?['"]/, '语言存储键统一从 utils/locale 导入', path => path !== 'utils/locale.ts'],
  [/\bfriendlyMessage\b/, '统一使用 utils/feedback.errorMessage'],
  [/\bwindow\s*\.\s*(?:confirm|alert)\s*\(/, '使用应用对话框或通知'],
  [/\bfetch\s*\(/, '普通请求使用 api 或 localHttp', path => !streaming.has(path)],
  [/\.response\?*\.data\?*\.message\b/, '界面错误统一使用 errorMessage', path => /^(pages|components|composables)\//.test(path)]
]
let violations = 0
function check(dir = '') {
  for (const entry of readdirSync(join('src', dir), { withFileTypes: true })) {
    const path = join(dir, entry.name).replaceAll('\\', '/')
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__') check(path)
      continue
    }
    if (!/\.(ts|js|vue)$/.test(path) || /\.(test|spec)\./.test(path)) continue
    const lines = readFileSync(join('src', path), 'utf8').split('\n')
    lines.forEach((line, i) => {
      if (/^\s*(\/\/|\*|<!--)/.test(line)) return
      for (const [pattern, message, applies] of rules) {
        if ((!applies || applies(path)) && pattern.test(line)) {
          console.error(`src/${path}:${i + 1} ${message}`)
          violations++
        }
      }
    })
  }
}
check()
console.log(`GUI 一致性检查发现 ${violations} 处违规`)
if (violations) process.exitCode = 1
