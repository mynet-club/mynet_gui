import { describe, expect, it, vi } from 'vitest'
import { createThrottledRunner, renderAssistantMarkdown } from '../markdown'

describe('renderAssistantMarkdown', () => {
  it('returns empty string for empty input', () => {
    expect(renderAssistantMarkdown('')).toBe('')
  })

  it('strips script, iframe, inline event handlers, and javascript: URIs (XSS protection)', () => {
    const malicious = [
      '正常文本',
      '<script>alert(1)</script>',
      '<iframe src="https://evil.example/x"></iframe>',
      '<img src="x" onerror="alert(2)">',
      '<a href="javascript:alert(3)">点我</a>',
      '[点击](javascript:alert(4))',
      '<div onclick="alert(5)">safe</div>',
    ].join('\n\n')

    const html = renderAssistantMarkdown(malicious)
    expect(html).toContain('正常文本')
    expect(html).not.toMatch(/<script\b/i)
    expect(html).not.toMatch(/<iframe\b/i)
    expect(html).not.toMatch(/\son[a-z]+\s*=/i)
    expect(html).not.toMatch(/javascript:/i)
  })

  it('enforces target="_blank" and rel="noopener noreferrer" on external links', () => {
    const html = renderAssistantMarkdown('查看 [MyNet 文档](https://mynet.club/docs)')
    expect(html).toContain('href="https://mynet.club/docs"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
  })

  it('renders fenced code blocks with language badge and delegated copy button (no inline onclick)', () => {
    const md = '```bash\nmynet status --json\n```'
    const html = renderAssistantMarkdown(md)
    expect(html).toContain('class="md-code-block"')
    expect(html).toContain('class="md-code-lang">bash</span>')
    expect(html).toContain('class="copy-code-btn"')
    expect(html).toContain('class="language-bash"')
    expect(html).toContain('mynet status --json')
    expect(html).not.toMatch(/onclick=/i)
  })

  it('wraps GFM tables in a horizontal scroll container', () => {
    const md = '| 节点 | 状态 |\n| --- | --- |\n| router-1 | online |'
    const html = renderAssistantMarkdown(md)
    expect(html).toContain('class="md-table-wrap"')
    expect(html).toContain('<table>')
    expect(html).toContain('router-1')
  })
})

describe('createThrottledRunner', () => {
  it('coalesces rapid streaming updates and flushes trailing call', () => {
    vi.useFakeTimers()
    const fn = vi.fn()
    const runner = createThrottledRunner(fn, 60)

    runner.schedule()
    expect(fn).toHaveBeenCalledTimes(1)

    runner.schedule()
    runner.schedule()
    runner.schedule()
    expect(fn).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(60)
    expect(fn).toHaveBeenCalledTimes(2)

    runner.schedule()
    runner.flush()
    expect(fn).toHaveBeenCalledTimes(3)

    runner.cancel()
    vi.useRealTimers()
  })
})
