import { Marked, Renderer, type Tokens } from 'marked'
import DOMPurify from 'dompurify'

const SAFE_LINK_SCHEME = /^(https?:|mailto:|#|\/)/i
const DANGEROUS_URI = /^\s*(javascript|vbscript|data)\s*:/i

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function sanitizeHref(href: string | null | undefined): string | null {
  if (!href) return null
  // eslint-disable-next-line no-control-regex
  const normalized = href.replace(/[\u0000-\u001F\u007F]+/g, '').trim()
  if (!normalized || DANGEROUS_URI.test(normalized)) return null
  if (SAFE_LINK_SCHEME.test(normalized)) return normalized
  // 相对路径（不含冒号协议头）允许
  if (!normalized.includes(':')) return normalized
  return null
}

function createMarkedInstance(): Marked {
  const renderer = new Renderer()

  renderer.code = function ({ text, lang }: Tokens.Code): string {
    const rawLang = (lang || '').trim().split(/\s+/)[0] || ''
    const safeLang = rawLang.replace(/[^a-zA-Z0-9_+#.-]/g, '')
    const displayLang = safeLang || 'text'
    const langClass = safeLang ? ` class="language-${escapeHtml(safeLang)}"` : ''
    return (
      '<div class="md-code-block">'
      + '<div class="md-code-header">'
      + `<span class="md-code-lang">${escapeHtml(displayLang)}</span>`
      + '<button type="button" class="copy-code-btn" data-copy-state="idle" aria-label="复制代码">复制</button>'
      + '</div>'
      + `<pre><code${langClass}>${escapeHtml(text)}</code></pre>`
      + '</div>'
    )
  }

  renderer.table = function (token: Tokens.Table): string {
    const tableHtml = Renderer.prototype.table.call(this, token)
    return `<div class="md-table-wrap">${tableHtml}</div>`
  }

  renderer.link = function ({ href, title, tokens }: Tokens.Link): string {
    const inner = this.parser.parseInline(tokens)
    const safeHref = sanitizeHref(href)
    if (!safeHref) {
      return `<span>${inner}</span>`
    }
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : ''
    return `<a href="${escapeHtml(safeHref)}"${titleAttr} target="_blank" rel="noopener noreferrer">${inner}</a>`
  }

  return new Marked({
    async: false,
    breaks: true,
    gfm: true,
    renderer,
  })
}

const markedInstance = createMarkedInstance()

let domPurifyHooked = false

function ensureDomPurifyHooks(): void {
  if (domPurifyHooked || !DOMPurify.isSupported) return
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      const href = node.getAttribute('href')
      const safe = sanitizeHref(href)
      if (!safe) {
        node.removeAttribute('href')
      } else {
        node.setAttribute('href', safe)
        node.setAttribute('target', '_blank')
        node.setAttribute('rel', 'noopener noreferrer')
      }
    }
  })
  domPurifyHooked = true
}

/**
 * Node/SSR 环境兜底净化（当 DOMPurify 因无浏览器 DOM 未激活时生效）。
 * 浏览器运行时优先由 DOMPurify.sanitize 执行严格 DOM 级净化。
 */
function sanitizeFallbackHtml(html: string): string {
  let clean = html
  // 移除危险标签及其内容
  clean = clean.replace(/<(script|iframe|object|embed|style|svg|form|textarea|select|meta|link|base)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
  clean = clean.replace(/<(script|iframe|object|embed|style|svg|form|input|meta|link|base)\b[^>]*\/?>/gi, '')
  // 移除所有内联事件处理器 on*="..." / on*='...' / on*=unquoted
  clean = clean.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  // 过滤危险 URI 协议并强制外链安全属性
  clean = clean.replace(/<a\b([^>]*)>/gi, (_match, rawAttrs: string) => {
    const hrefMatch = rawAttrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
    const rawHref = hrefMatch ? (hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3] ?? '') : ''
    const safeHref = sanitizeHref(rawHref)
    let attrs = rawAttrs
      .replace(/\btarget\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\brel\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\bhref\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .trim()
    if (safeHref) {
      attrs = `href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer"${attrs ? ` ${attrs}` : ''}`
    }
    return attrs ? `<a ${attrs}>` : '<a>'
  })
  // 兜底清除残留的 javascript:/vbscript: 属性值
  clean = clean.replace(/\b(href|src)\s*=\s*(?:"\s*(?:javascript|vbscript|data):[^"]*"|'\s*(?:javascript|vbscript|data):[^']*')/gi, '')
  return clean
}

/**
 * 将 AI 回复的 Markdown 文本安全渲染为 HTML（marked + DOMPurify）。
 * - 严格禁止 <script>、<iframe>、内联事件处理器、javascript: 链接；
 * - 所有外链自动附加 target="_blank" rel="noopener noreferrer"；
 * - 代码块带语言标签与无内联事件的 .copy-code-btn 复制按钮；
 * - 表格外层包裹 .md-table-wrap 支持窄屏横向滚动。
 */
export function renderAssistantMarkdown(text: string): string {
  if (!text) return ''
  const rawHtml = markedInstance.parse(text) as string

  if (typeof window !== 'undefined' && DOMPurify.isSupported) {
    ensureDomPurifyHooks()
    return DOMPurify.sanitize(rawHtml, {
      USE_PROFILES: { html: true },
      ADD_TAGS: ['button'],
      ADD_ATTR: ['target', 'rel', 'type', 'class', 'aria-label', 'data-copy-state'],
      FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'style', 'form', 'input', 'textarea', 'select', 'meta', 'link', 'base'],
      FORBID_ATTR: ['style'],
    })
  }

  return sanitizeFallbackHtml(rawHtml)
}

export const renderAiMarkdown = renderAssistantMarkdown

/**
 * 复制文本到剪贴板（带 execCommand 降级）。
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fallback below
  }
  if (typeof document === 'undefined') return false
  try {
    const el = document.createElement('textarea')
    el.value = text
    el.setAttribute('readonly', '')
    el.style.position = 'fixed'
    el.style.opacity = '0'
    document.body.appendChild(el)
    el.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(el)
    return ok
  } catch {
    return false
  }
}

/**
 * 容器事件委托：点击 .copy-code-btn 时复制相邻 <code> 内容，并短暂切换为「已复制」。
 */
export async function handleMarkdownCodeCopy(event: MouseEvent): Promise<boolean> {
  const target = event.target as HTMLElement | null
  const button = target?.closest?.('.copy-code-btn') as HTMLButtonElement | null
  if (!button) return false

  const block = button.closest('.md-code-block')
  const codeEl = block?.querySelector('pre code')
  const text = codeEl?.textContent ?? ''
  if (!text) return false

  const copied = await copyTextToClipboard(text)
  if (!copied) return false

  button.dataset.copyState = 'copied'
  button.textContent = '已复制'
  const existingTimer = Number(button.dataset.copyTimer || 0)
  if (existingTimer) window.clearTimeout(existingTimer)
  const timerId = window.setTimeout(() => {
    button.dataset.copyState = 'idle'
    button.textContent = '复制'
    delete button.dataset.copyTimer
  }, 1800)
  button.dataset.copyTimer = String(timerId)
  return true
}

export interface ThrottledRunner {
  schedule: () => void
  flush: () => void
  cancel: () => void
}

/**
 * 流式输出轻量节流器（默认 ~60ms 合并一次渲染/滚动），避免逐 token 触发全量重排。
 */
export function createThrottledRunner(fn: () => void, intervalMs = 60): ThrottledRunner {
  let timer: ReturnType<typeof setTimeout> | null = null
  let pending = false
  let lastRun = 0

  const runNow = () => {
    timer = null
    pending = false
    lastRun = Date.now()
    fn()
  }

  return {
    schedule() {
      pending = true
      const elapsed = Date.now() - lastRun
      if (elapsed >= intervalMs && timer === null) {
        runNow()
        return
      }
      if (timer === null) {
        timer = setTimeout(runNow, Math.max(0, intervalMs - elapsed))
      }
    },
    flush() {
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
      if (pending) {
        runNow()
      }
    },
    cancel() {
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
      pending = false
    },
  }
}
