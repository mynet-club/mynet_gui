import { describe, it, expect } from 'vitest'
import { buildClaimQrPayload } from '../qrCode'

describe('buildClaimQrPayload', () => {
  it('carries gateway, token and node id so the phone can check local keys first', () => {
    expect(buildClaimQrPayload('my.mynet.club', 'ab'.repeat(32), 6033913161170581)).toBe(
      `mynet://claim?gw=gw.mynet.club&token=${'ab'.repeat(32)}&node=6033913161170581`,
    )
  })

  it('omits node when unknown but keeps the payload usable', () => {
    expect(buildClaimQrPayload('gw.mynet.club', 'cd'.repeat(32))).toBe(
      `mynet://claim?gw=gw.mynet.club&token=${'cd'.repeat(32)}`,
    )
  })
})
