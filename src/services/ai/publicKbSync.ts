/**
 * 公共知识库本地同步与离线检索（对接 /api/v1/public/kb/*）。
 *
 * 设计要点：
 * - 单源多发：从云端公开端点按 manifest.sha256 增量拉取 chunks.jsonl 缓存到本地；
 * - 隐私与离线优先：本机 BYO AI 助手直接检索本地缓存的 JSONL，无需把排障问题发给云端 AI；
 * - 同款分词：中文 bigram + 空格/标点分词，与服务端 SystemKbSearchService / PublicKbService 一致。
 */
import { api } from '../api'

export interface PublicKbManifest {
  schema_version: number
  version: string
  sha256: string
  doc_count: number
  chunk_count: number
  updated_at: string
  jsonl_url: string
  docs_url?: string
  search_url?: string
}

export interface PublicKbChunk {
  id: string
  slug: string
  title: string
  heading: string
  module: string
  locale: string
  version: string
  url: string
  content: string
}

export interface LocalKbSearchHit {
  id: string
  slug: string
  title: string
  heading: string
  url: string
  snippet: string
  score: number
}

export interface PublicKbSyncStatus {
  synced: boolean
  fromCache: boolean
  version: string
  sha256: string
  docCount: number
  chunkCount: number
  syncedAt: string | null
  error?: string
}

export const PUBLIC_KB_MANIFEST_KEY = 'mynet_public_kb_manifest_v1'
export const PUBLIC_KB_CHUNKS_KEY = 'mynet_public_kb_chunks_v1'
export const PUBLIC_KB_SYNCED_AT_KEY = 'mynet_public_kb_synced_at_v1'

export function parseKbJsonl(jsonlText: string): PublicKbChunk[] {
  const chunks: PublicKbChunk[] = []
  for (const rawLine of jsonlText.split('\n')) {
    const line = rawLine.trim()
    if (!line) continue
    try {
      const parsed = JSON.parse(line) as Partial<PublicKbChunk>
      if (typeof parsed.id === 'string' && typeof parsed.content === 'string') {
        chunks.push({
          id: parsed.id,
          slug: String(parsed.slug ?? ''),
          title: String(parsed.title ?? ''),
          heading: String(parsed.heading ?? ''),
          module: String(parsed.module ?? 'mynet'),
          locale: String(parsed.locale ?? 'zh'),
          version: String(parsed.version ?? ''),
          url: String(parsed.url ?? ''),
          content: parsed.content,
        })
      }
    } catch {
      /* 忽略损坏单行 */
    }
  }
  return chunks
}

export function loadCachedKbManifest(): PublicKbManifest | null {
  try {
    const raw = localStorage.getItem(PUBLIC_KB_MANIFEST_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as PublicKbManifest
    if (parsed && typeof parsed.sha256 === 'string') return parsed
    return null
  } catch {
    return null
  }
}

export function loadCachedKbChunks(): PublicKbChunk[] {
  try {
    const raw = localStorage.getItem(PUBLIC_KB_CHUNKS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as PublicKbChunk[]) : []
  } catch {
    return []
  }
}

export function getCachedKbStatus(): PublicKbSyncStatus {
  const manifest = loadCachedKbManifest()
  const chunks = loadCachedKbChunks()
  let syncedAt: string | null = null
  try {
    syncedAt = localStorage.getItem(PUBLIC_KB_SYNCED_AT_KEY)
  } catch {
    syncedAt = null
  }
  return {
    synced: Boolean(manifest && chunks.length > 0),
    fromCache: true,
    version: manifest?.version ?? '',
    sha256: manifest?.sha256 ?? '',
    docCount: manifest?.doc_count ?? 0,
    chunkCount: chunks.length,
    syncedAt,
  }
}

export function saveCachedKb(manifest: PublicKbManifest, chunks: PublicKbChunk[]): void {
  try {
    localStorage.setItem(PUBLIC_KB_MANIFEST_KEY, JSON.stringify(manifest))
    localStorage.setItem(PUBLIC_KB_CHUNKS_KEY, JSON.stringify(chunks))
    localStorage.setItem(PUBLIC_KB_SYNCED_AT_KEY, new Date().toISOString())
  } catch {
    /* localStorage 配额满时静默忽略，内存查询仍可正常工作 */
  }
}

let inMemoryChunks: PublicKbChunk[] | null = null
let inFlightSync: Promise<PublicKbSyncStatus> | null = null

export function resetKbMemoryCacheForTest(): void {
  inMemoryChunks = null
  inFlightSync = null
}

/**
 * 同步公共知识库到本地：先查 manifest.sha256，仅版本变化或 force=true 时下载 chunks.jsonl。
 * 网络不可达时静默降级为本地已有缓存。
 */
export async function syncPublicKb(options: { force?: boolean } = {}): Promise<PublicKbSyncStatus> {
  if (inFlightSync && !options.force) {
    return inFlightSync
  }

  const run = async (): Promise<PublicKbSyncStatus> => {
    const cachedManifest = loadCachedKbManifest()
    const cachedChunks = inMemoryChunks ?? loadCachedKbChunks()

    try {
      const manifestResp = await api.get('/public/kb/manifest')
      const manifest = (manifestResp.data?.data ?? manifestResp.data) as PublicKbManifest | null
      if (!manifest || typeof manifest.sha256 !== 'string') {
        throw new Error('公共知识库清单格式无效')
      }

      if (!options.force && cachedManifest?.sha256 === manifest.sha256 && cachedChunks.length > 0) {
        inMemoryChunks = cachedChunks
        return {
          synced: true,
          fromCache: true,
          version: manifest.version,
          sha256: manifest.sha256,
          docCount: manifest.doc_count,
          chunkCount: cachedChunks.length,
          syncedAt: localStorage.getItem(PUBLIC_KB_SYNCED_AT_KEY),
        }
      }

      const jsonlResp = await api.get('/public/kb/chunks.jsonl', { responseType: 'text' })
      const rawJsonl = typeof jsonlResp.data === 'string' ? jsonlResp.data : String(jsonlResp.data ?? '')
      const chunks = parseKbJsonl(rawJsonl)
      inMemoryChunks = chunks
      saveCachedKb(manifest, chunks)

      return {
        synced: true,
        fromCache: false,
        version: manifest.version,
        sha256: manifest.sha256,
        docCount: manifest.doc_count,
        chunkCount: chunks.length,
        syncedAt: new Date().toISOString(),
      }
    } catch (err) {
      if (cachedChunks.length > 0) {
        inMemoryChunks = cachedChunks
      }
      return {
        ...getCachedKbStatus(),
        error: (err as Error)?.message || '公共知识库同步失败，已使用本地缓存',
      }
    } finally {
      inFlightSync = null
    }
  }

  inFlightSync = run()
  return inFlightSync
}

export function tokenizeKbQuery(query: string): string[] {
  const tokens: string[] = []
  const parts = query.split(/[\s,，。？?!！、/:：]+/)
  for (const raw of parts) {
    const word = raw.trim()
    if (!word) continue
    if (/^[\u4e00-\u9fff]+$/.test(word) && word.length > 2) {
      for (let i = 0; i < word.length - 1; i++) {
        tokens.push(word.slice(i, i + 2))
      }
    } else {
      tokens.push(word.toLowerCase())
    }
  }
  return Array.from(new Set(tokens))
}

/**
 * 纯本地检索已同步的 JSONL 知识库（零云端 AI 调用）。
 */
export function searchCachedKb(query: string, topK = 5, chunksOverride?: readonly PublicKbChunk[]): LocalKbSearchHit[] {
  const trimmed = query.trim()
  if (!trimmed) return []

  const tokens = tokenizeKbQuery(trimmed)
  if (tokens.length === 0) return []

  const chunks = chunksOverride ?? inMemoryChunks ?? loadCachedKbChunks()
  if (chunks.length === 0) return []

  const scored: LocalKbSearchHit[] = []
  for (const chunk of chunks) {
    const haystack = `${chunk.title}\n${chunk.heading}\n${chunk.content}`.toLowerCase()
    let hits = 0
    for (const token of tokens) {
      if (haystack.includes(token)) hits += 1
    }
    if (hits === 0) continue

    scored.push({
      id: chunk.id,
      slug: chunk.slug,
      title: chunk.title,
      heading: chunk.heading,
      url: chunk.url,
      snippet: chunk.content.slice(0, 600),
      score: Math.round((hits / tokens.length) * 10000) / 10000,
    })
  }

  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, Math.min(10, Math.max(1, topK)))
}

/**
 * 检索公共知识库：若本地尚未缓存则自动触发一次同步，随后在本地 JSONL 检索；
 * 若本地仍无数据且在线，自动兜底调 /api/v1/public/kb/search。
 */
export async function searchPublicKbLocalFirst(query: string, topK = 5): Promise<{
  source: 'local_jsonl' | 'remote_search' | 'empty'
  count: number
  items: LocalKbSearchHit[]
}> {
  const existing = inMemoryChunks ?? loadCachedKbChunks()
  if (existing.length === 0) {
    await syncPublicKb()
  }

  const localHits = searchCachedKb(query, topK)
  if (localHits.length > 0 || (inMemoryChunks ?? loadCachedKbChunks()).length > 0) {
    return {
      source: 'local_jsonl',
      count: localHits.length,
      items: localHits,
    }
  }

  try {
    const resp = await api.get('/public/kb/search', {
      params: { q: query, top_k: Math.min(10, Math.max(1, topK)) },
    })
    const items = (resp.data?.data?.items ?? []) as LocalKbSearchHit[]
    return {
      source: 'remote_search',
      count: items.length,
      items,
    }
  } catch {
    return {
      source: 'empty',
      count: 0,
      items: [],
    }
  }
}
