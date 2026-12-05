import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockGet } = vi.hoisted(() => ({ mockGet: vi.fn() }))

vi.mock('../../api', () => ({
  api: {
    get: mockGet,
  },
}))

import {
  PUBLIC_KB_CHUNKS_KEY,
  PUBLIC_KB_MANIFEST_KEY,
  parseKbJsonl,
  resetKbMemoryCacheForTest,
  searchCachedKb,
  searchPublicKbLocalFirst,
  syncPublicKb,
} from '../publicKbSync'

const SAMPLE_JSONL = [
  JSON.stringify({
    id: 'mynet-ai-privacy-and-byo#c1',
    slug: 'mynet-ai-privacy-and-byo',
    title: 'MyNet AI 隐私与 BYO',
    heading: '为什么本机排障使用 BYO',
    module: 'mynet',
    locale: 'zh',
    version: '2026-12-05',
    url: '/api/v1/public/kb/docs/mynet-ai-privacy-and-byo',
    content: '私钥永不离开本机，本机排障日志先脱敏再发给自带的 BYO 模型。',
  }),
  JSON.stringify({
    id: 'mynet-mesh-and-claim#c1',
    slug: 'mynet-mesh-and-claim',
    title: '按需互通与装机 Token',
    heading: '一次性装机 Token',
    module: 'mynet',
    locale: 'zh',
    version: '2026-12-05',
    url: '/api/v1/public/kb/docs/mynet-mesh-and-claim',
    content: '使用 mynet node claim --token 在 10 分钟内完成免密入网绑定。',
  }),
].join('\n')

function installMemoryStorage(): void {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)) },
    removeItem: (k: string) => { store.delete(k) },
    clear: () => { store.clear() },
  })
}

describe('publicKbSync', () => {
  beforeEach(() => {
    installMemoryStorage()
    resetKbMemoryCacheForTest()
    mockGet.mockReset()
  })

  it('parses valid JSONL lines and ignores malformed lines', () => {
    const chunks = parseKbJsonl(`${SAMPLE_JSONL}\nnot-json\n`)
    expect(chunks).toHaveLength(2)
    expect(chunks[0]?.slug).toBe('mynet-ai-privacy-and-byo')
  })

  it('syncs chunks on first load and skips redownload when sha256 matches', async () => {
    mockGet
      .mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            schema_version: 1,
            version: '2026-12-05',
            sha256: 'abc123',
            doc_count: 2,
            chunk_count: 2,
            updated_at: '2026-12-05T00:00:00Z',
            jsonl_url: '/api/v1/public/kb/chunks.jsonl',
          },
        },
      })
      .mockResolvedValueOnce({ data: SAMPLE_JSONL })

    const first = await syncPublicKb()
    expect(first.synced).toBe(true)
    expect(first.fromCache).toBe(false)
    expect(first.chunkCount).toBe(2)
    expect(localStorage.getItem(PUBLIC_KB_MANIFEST_KEY)).toContain('abc123')
    expect(localStorage.getItem(PUBLIC_KB_CHUNKS_KEY)).toContain('私钥永不离开本机')

    mockGet.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          schema_version: 1,
          version: '2026-12-05',
          sha256: 'abc123',
          doc_count: 2,
          chunk_count: 2,
          updated_at: '2026-12-05T00:00:00Z',
          jsonl_url: '/api/v1/public/kb/chunks.jsonl',
        },
      },
    })

    const second = await syncPublicKb()
    expect(second.fromCache).toBe(true)
    expect(mockGet).toHaveBeenCalledTimes(3)
  })

  it('searches locally cached JSONL with Chinese bigrams without calling remote API', async () => {
    const chunks = parseKbJsonl(SAMPLE_JSONL)
    const hits = searchCachedKb('为什么本机用 BYO 私钥安全', 5, chunks)
    expect(hits.length).toBeGreaterThan(0)
    expect(hits[0]?.slug).toBe('mynet-ai-privacy-and-byo')

    localStorage.setItem(PUBLIC_KB_CHUNKS_KEY, JSON.stringify(chunks))
    const localResult = await searchPublicKbLocalFirst('一次性装机 Token', 3)
    expect(localResult.source).toBe('local_jsonl')
    expect(localResult.items[0]?.slug).toBe('mynet-mesh-and-claim')
    expect(mockGet).not.toHaveBeenCalled()
  })
})
