import { expect, it, vi } from 'vitest'
import { nodeService } from '../services/node/nodeService'
import { adviceDetail, useMobileAdvice } from './useMobileAdvice'

vi.mock('../services/node/nodeService', () => ({
  nodeService: {
    mobileRecommendations: vi.fn(async () => [
      { node_id: '6033913161170582', node_name: 'Phone', os: 'android', mtu: 1400, target: 1324 }
    ]),
    optimizeMobileMtu: vi.fn()
  }
}))

it('saves only once and reminds the user to reconnect after success', async () => {
  const { mobileAdvice, loadAdvice, optimize } = useMobileAdvice()
  await loadAdvice()
  const row = mobileAdvice.value[0]!
  expect(adviceDetail(row)).toContain('1400 调至 1324')
  vi.mocked(nodeService.optimizeMobileMtu).mockResolvedValueOnce({ changed: true, mtu: 1324 })
  await Promise.all([optimize(row), optimize(row)])
  expect(nodeService.optimizeMobileMtu).toHaveBeenCalledTimes(1)
  expect(nodeService.optimizeMobileMtu).toHaveBeenCalledWith('6033913161170582')
  expect(adviceDetail(row)).toContain('重新连接')
})

it('allows retry on failure and drops stale advice without claiming a change', async () => {
  const { mobileAdvice, loadAdvice, optimize } = useMobileAdvice()
  await loadAdvice()
  const row = mobileAdvice.value[0]!
  vi.mocked(nodeService.optimizeMobileMtu).mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ changed: false, mtu: 1280 })
  await optimize(row)
  expect(row.state).toBe('error')
  await optimize(row)
  expect(mobileAdvice.value).toHaveLength(0)
})
