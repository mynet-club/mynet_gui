/**
 * GUI ↔ 托盘界面模式同步（极速模式 lite vs 专家模式 expert）
 *
 * 本机模式下通过 mynetd localapi `/api/v1/ui/mode` 共享当前模式，
 * 使系统托盘菜单能够实时感知并动态切换极速/专家菜单内容。
 */

export type SharedUiMode = 'lite' | 'expert'

const UI_MODE_STORAGE_KEY = 'mynet_ui_mode'
const UI_MODE_API_PATH = '/api/v1/ui/mode'

let lastSyncedMode: SharedUiMode | null = null

export function normalizeSharedUiMode(raw: unknown): SharedUiMode {
  const s = String(raw || '').trim().toLowerCase()
  return s === 'expert' || s === 'pro' ? 'expert' : 'lite'
}

export function modeForRoutePath(path: string): SharedUiMode | null {
  const p = String(path || '').trim()
  if (!p) return null
  if (p === '/lite' || p.startsWith('/lite/')) {
    return 'lite'
  }
  if (
    p === '/local' ||
    p.startsWith('/local/') ||
    p === '/cloud' ||
    p.startsWith('/cloud/') ||
    p === '/app' ||
    p.startsWith('/app/') ||
    p === '/diagnostics' ||
    p === '/acceleration' ||
    p === '/split'
  ) {
    return 'expert'
  }
  return null
}

function isLocalHostname(): boolean {
  try {
    const raw = typeof window !== 'undefined' && window.location ? window.location.hostname : ''
    const h = String(raw || '').toLowerCase()
    return h === '127.0.0.1' || h === 'localhost' || h === '[::1]' || h === '::1'
  } catch {
    return false
  }
}

export function resetUiModeSyncCache(): void {
  lastSyncedMode = null
}

export async function syncUiModeToLocalApi(
  mode: SharedUiMode,
  source: 'gui' | 'tray' = 'gui',
  force = false
): Promise<boolean> {
  const norm = normalizeSharedUiMode(mode)
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(UI_MODE_STORAGE_KEY, norm === 'expert' ? 'pro' : 'lite')
    }
  } catch {
    /* ignore storage errors */
  }
  if (!isLocalHostname() || typeof fetch === 'undefined') {
    return false
  }
  if (!force && lastSyncedMode === norm) {
    return true
  }
  try {
    const res = await fetch(UI_MODE_API_PATH, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: norm, source }),
    })
    if (res.ok) {
      lastSyncedMode = norm
      return true
    }
  } catch {
    /* best-effort sync; daemon may be restarting */
  }
  return false
}

export async function fetchUiModeFromLocalApi(): Promise<SharedUiMode | null> {
  if (!isLocalHostname() || typeof fetch === 'undefined') {
    return null
  }
  try {
    const res = await fetch(UI_MODE_API_PATH, { method: 'GET' })
    if (!res.ok) return null
    const body = await res.json()
    if (body?.success && body?.data?.mode) {
      const norm = normalizeSharedUiMode(body.data.mode)
      lastSyncedMode = norm
      return norm
    }
  } catch {
    /* ignore */
  }
  return null
}
