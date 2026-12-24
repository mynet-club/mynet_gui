// @vitest-environment node
import axios from 'axios'
import { describe, expect, it } from 'vitest'
import { localApi, localHttp } from '../localApi'

type Helper = { url: string; node_id: string }
const helperAPath = process.env.MYNET_P66_HELPER_A
const helperBPath = process.env.MYNET_P66_HELPER_B
const payloadGate = process.env.MYNET_P66_PAYLOAD_GATE
const payloadRelease = process.env.MYNET_P66_PAYLOAD_RELEASE

async function attach(url: string) {
  const response = await axios.get(`${url}/`, { adapter: 'http', proxy: false, maxRedirects: 0 })
  const setCookie = response.headers['set-cookie']
  const cookie = Array.isArray(setCookie) ? setCookie[0]?.split(';', 1)[0] : undefined
  if (!cookie) throw new Error('localapi did not issue its browser session cookie')
  localHttp.defaults.baseURL = `${url}/api/v1`
  localHttp.defaults.adapter = 'http'
  localHttp.defaults.proxy = false
  localHttp.defaults.maxRedirects = 0
  localHttp.defaults.headers.common.Origin = url
  localHttp.defaults.headers.common.Cookie = cookie
}

describe.skipIf(!helperAPath || !helperBPath)('P66 GUI to real UTC managers', () => {
  it('enables two real managers and stops them through the GUI local API', async () => {
    const first = JSON.parse(await import('node:fs/promises').then(fs => fs.readFile(helperAPath!, 'utf8'))) as Helper
    const second = JSON.parse(await import('node:fs/promises').then(fs => fs.readFile(helperBPath!, 'utf8'))) as Helper
    for (const helper of [first, second]) {
      if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(helper.url)) throw new Error('expected a loopback localapi')
      await attach(helper.url)
      const enabled = await localApi.utcAction({ node_id: helper.node_id, operation: 'enable' })
      expect(enabled.applied).toBe(true)
      let status = await localApi.getUtcAcceleration()
      const deadline = Date.now() + 15_000
      while (status.running !== true && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 50))
        status = await localApi.getUtcAcceleration()
      }
      expect(status.enabled).toBe(true)
      expect(status.running).toBe(true)
    }
    if (!payloadGate || !payloadRelease) throw new Error('missing payload coordination files')
    const fs = await import('node:fs/promises')
    await fs.writeFile(payloadGate, 'both-enabled')
    const releaseDeadline = Date.now() + 30_000
    while (Date.now() < releaseDeadline) {
      try {
        await fs.access(payloadRelease)
        break
      } catch {
        await new Promise(resolve => setTimeout(resolve, 25))
      }
    }
    await fs.access(payloadRelease)
    for (const helper of [first, second]) {
      await attach(helper.url)
      const stopped = await localApi.putUtcAcceleration(false)
      expect(stopped.enabled).toBe(false)
      expect(stopped.running).toBe(false)
    }
  }, 100_000)
})
