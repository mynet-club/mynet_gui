import { expect, it, vi } from 'vitest'
import RouteDetailsDialog from '../RouteDetailsDialog.vue'

const { disconnectRoute, error } = vi.hoisted(() => ({ disconnectRoute: vi.fn(), error: vi.fn() }))
vi.mock('../../../composables/useRoutes', () => ({ useRoutes: () => ({ disconnectRoute }) }))
vi.mock('../../../composables/useNotify', () => ({ useNotify: () => ({ error }) }))
vi.mock('vue', async importOriginal => ({
  ...await importOriginal<typeof import('vue')>(),
  useSSRContext: () => ({ modules: new Set() }),
}))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

// Invoke the compiled SFC handler with its actual props and event boundary.
async function disconnect(route: { id?: string; route_id?: string | number }) {
  vi.clearAllMocks()
  const emit = vi.fn()
  const setup: unknown = RouteDetailsDialog.setup
  if (typeof setup !== 'function') throw new Error('Missing SFC setup')
  const dialog = setup({ route }, { emit, expose: () => {} })
  await dialog.handleDisconnect()
  return emit
}

it.each([{ id: '1' }, { route_id: ' ' }, { id: '1', route_id: '2' },
  { route_id: Number.MAX_SAFE_INTEGER + 1 }])('blocks invalid identity %o', async route => {
  const emit = await disconnect(route)
  expect(error).toHaveBeenCalledOnce()
  expect(disconnectRoute).not.toHaveBeenCalled()
  expect(emit).not.toHaveBeenCalled()
})

it.each([false, true])('preserves long IDs and closes only on success (%s)', async success => {
  const route_id = '9007199254740993123'
  disconnectRoute.mockResolvedValueOnce(success)
  const emit = await disconnect({ route_id })
  expect(disconnectRoute).toHaveBeenCalledWith(route_id)
  expect(emit).toHaveBeenCalledTimes(success ? 1 : 0)
  if (success) expect(emit).toHaveBeenCalledWith('close')
})
