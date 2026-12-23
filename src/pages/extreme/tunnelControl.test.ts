import { describe, expect, it, vi } from 'vitest'
import { createTunnelControl, tunnelFact } from './tunnelControl'

const stopped = { node_id: '7', state: 'STOPPED', process_up: false }
const running = { node_id: '7', state: 'RUNNING', process_up: true }
function setup() {
  const api = { getNodeStatus: vi.fn().mockResolvedValue(running), runCommand: vi.fn().mockResolvedValue({}) }
  return { api, control: createTunnelControl(api, () => '7') }
}

describe('local tunnel control', () => {
  it('waits for process confirmation and ignores repeated clicks', async () => {
    const { control, api } = setup()
    control.sync(stopped)
    const first = control.toggle()
    expect(control.phase.value).toBe('starting')
    await control.toggle()
    await first
    expect(api.runCommand).toHaveBeenCalledTimes(1)
    expect(api.runCommand).toHaveBeenCalledWith(['service', 'start'], 90000)
    expect(control.phase.value).toBe('running')
    api.getNodeStatus.mockResolvedValue(stopped)
    const last = control.toggle()
    expect(control.phase.value).toBe('stopping')
    await last
    expect(control.phase.value).toBe('stopped')
    expect(api.runCommand).toHaveBeenLastCalledWith(['service', 'stop'], 90000)
  })
  it('blocks invalid identity, contradictory state and denied actions', async () => {
    const { control, api } = setup()
    expect(tunnelFact(running, '8')).toBe('unknown')
    expect(tunnelFact({ ...running, process_up: false }, '7')).toBe('unknown')
    control.sync({ ...running, actions: { stop: false } })
    await control.toggle()
    expect(api.runCommand).not.toHaveBeenCalled()
  })
  it('allows stopping degraded and retrying failed nodes', () => {
    const { control } = setup()
    control.sync({ ...running, state: 'DEGRADED' })
    expect(control.action.value).toBe('stop')
    control.sync({ ...stopped, state: 'FAILED' })
    expect(control.action.value).toBe('start')
  })
  it('reconciles command failure and does not invent a running state', async () => {
    const { control, api } = setup()
    control.sync(stopped)
    api.runCommand.mockRejectedValue(new Error())
    api.getNodeStatus.mockRejectedValue(new Error())
    await control.toggle()
    expect(control.error.value).toBeTruthy()
    expect(control.busy.value).toBe(false)
    expect(control.action.value).toBeUndefined()
  })
  it('discards an earlier poll after a command', async () => {
    const { control, api } = setup()
    control.sync(stopped)
    let finish!: (value: typeof stopped) => void
    api.getNodeStatus.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const poll = control.poll()
    await control.toggle()
    finish(stopped)
    await poll
    expect(control.phase.value).toBe('running')
  })
  it('times out without assuming success', async () => {
    vi.useFakeTimers()
    try {
      const { control, api } = setup()
      control.sync(stopped)
      api.getNodeStatus.mockResolvedValue(stopped)
      const task = control.toggle()
      await vi.advanceTimersByTimeAsync(21000)
      await task
      expect(control.error.value).toContain('未能确认')
      expect(control.phase.value).toBe('stopped')
    } finally { vi.useRealTimers() }
  })
})

it('shares the local poll with peer status and invalidates it on failure', async () => {
  const { control, api } = setup()
  const receive = vi.fn()
  await control.poll(receive)
  expect(receive).toHaveBeenCalledWith(running)
  api.getNodeStatus.mockRejectedValueOnce(new Error('unavailable'))
  await control.poll(receive)
  expect(receive).toHaveBeenLastCalledWith(undefined)
})
