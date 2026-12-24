// 静态资料只在失效或显式刷新后重新读取。动态数据按请求开始时间限频，失败也不连续重试。
export const runtimeInterval = 5_000
export const metadataInterval = 60_000
export const heartbeatInterval = 30_000
export const activityInterval = 2_000

export function localRead<T>(
  fetchValue: () => Promise<T>, publish: (value: T) => void,
  fail: (error: unknown) => void, ttl = Infinity
) {
  let expires = 0
  let pending: Promise<void> | undefined

  function prime(value: T, started = Date.now()) {
    pending = undefined
    publish(value)
    expires = started + ttl
  }

  function read(force = false) {
    if (!force && pending) return pending
    if (!force && Date.now() < expires) return Promise.resolve()
    expires = Date.now() + (ttl === Infinity ? metadataInterval : ttl)
    const task = Promise.resolve().then(fetchValue).then(value => {
      if (pending !== task) return
      publish(value)
      if (ttl === Infinity) expires = Infinity
    }).catch(error => {
      if (pending === task) fail(error)
    }).finally(() => {
      if (pending === task) pending = undefined
    })
    pending = task
    return task
  }
  return { read, prime, invalidate() { pending = undefined; expires = 0 } }
}
