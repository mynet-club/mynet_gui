import { computed, ref } from 'vue'
import type { LocalNodeStatus } from '../../types/local'

type Action = 'start' | 'stop'
type Phase = 'unknown' | 'starting' | 'stopping' | 'running' | 'stopped' | 'failed' | 'degraded'
const labels: Record<Phase, string> = {
  unknown: '状态未知', starting: '启动中…', stopping: '停止中…',
  running: '在线', stopped: '已停止', failed: '启动失败', degraded: '连接异常'
}

export function tunnelFact(ns: LocalNodeStatus | undefined, id: string): Phase {
  if (!id || !ns || String(ns.node_id) !== id ||
      (ns.active_node_id && String(ns.active_node_id) !== id)) return 'unknown'
  if (ns.process_up === true) {
    if (ns.state === 'DEGRADED') return 'degraded'
    if (ns.state === 'RUNNING') return 'running'
  } else if (ns.process_up === false) {
    if (ns.state === 'FAILED') return 'failed'
    if (ns.state === 'STOPPED' || ns.state === 'CONFIGURED') return 'stopped'
  }
  return 'unknown'
}

interface Gateway {
  getNodeStatus: () => Promise<LocalNodeStatus>
  runCommand: (argv: string[], timeout: number) => Promise<unknown>
}

export function createTunnelControl(api: Gateway, currentId: () => string) {
  const snapshot = ref<LocalNodeStatus>()
  const pending = ref<Action>()
  const error = ref('')
  let generation = 0
  let disposed = false
  let checking = false
  const phase = computed(() => pending.value === 'start' ? 'starting' :
    pending.value === 'stop' ? 'stopping' : tunnelFact(snapshot.value, currentId()))
  const label = computed(() => labels[phase.value])
  const busy = computed(() => !!pending.value)
  const action = computed<Action | undefined>(() => {
    const state = phase.value
    const next = state === 'running' || state === 'degraded' ? 'stop' :
      state === 'stopped' || state === 'failed' ? 'start' : undefined
    const allowed = snapshot.value?.actions as Record<string, boolean> | undefined
    return next && (!allowed || allowed[next] === true) ? next : undefined
  })
  const button = computed(() => busy.value ? label.value : action.value === 'stop' ? '停止组网' :
    action.value === 'start' ? (phase.value === 'failed' ? '重新启动' : '启动组网') : '暂不可用')

  function sync(ns?: LocalNodeStatus) {
    if (disposed || busy.value) return
    generation++
    snapshot.value = ns
  }

  async function poll(onSnapshot?: (ns: LocalNodeStatus | undefined) => void) {
    if (disposed || busy.value || checking || !currentId()) return
    checking = true
    const token = generation
    try {
      const ns = await api.getNodeStatus().catch(() => undefined)
      if (token === generation && !disposed && !busy.value) {
        sync(ns)
        onSnapshot?.(ns)
      }
    } finally {
      checking = false
    }
  }

  async function toggle() {
    const op = action.value
    if (disposed || !op) return
    const id = currentId()
    generation++
    pending.value = op
    error.value = ''
    try {
      await api.runCommand(['service', op], 90000)
      const deadline = Date.now() + 20000
      do {
        if (disposed || currentId() !== id) return
        const ns = await api.getNodeStatus().catch(() => undefined)
        if (disposed || currentId() !== id) return
        snapshot.value = ns
        const fact = tunnelFact(ns, id)
        if (fact === (op === 'start' ? 'running' : 'stopped')) return
        if (op === 'start' && fact === 'failed') {
          error.value = ns?.one_line || '组网启动失败，请重试'
          return
        }
        await new Promise(resolve => setTimeout(resolve, 1000))
      } while (Date.now() < deadline)
      error.value = '未能确认组网操作完成，请刷新状态'
    } catch {
      error.value = op === 'start' ? '启动未确认，请检查组网状态' : '停止未确认，请检查组网状态'
      snapshot.value = disposed ? undefined : await api.getNodeStatus().catch(() => undefined)
    } finally {
      pending.value = undefined
    }
  }

  return { phase, label, button, action, busy, error, sync, poll, toggle,
    dispose: () => { disposed = true; generation++ } }
}
