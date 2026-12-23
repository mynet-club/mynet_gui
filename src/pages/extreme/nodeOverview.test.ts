import { expect, it } from 'vitest'
import { addresses, desktopTarget, deviceSummary, gatewayRole } from './nodeOverview'
import type { ExtremeDevice } from './extremePresets'

const pc: ExtremeDevice = { id: '1', name: 'PC', os: 'Windows', vip: '10.0.0.2',
  online: true, isLocal: false, isFriend: false, isExitCandidate: false }

it('uses gateway bit independently of system forwarding and acceleration', () => {
  expect([1,4,5].map(gatewayRole)).toEqual([false,true,true])
  expect(deviceSummary({...pc, info:{ip_forwarding:true}})).not.toContain('转发')
  expect(deviceSummary({...pc, gateway:true})).toContain('未上报')
  expect(deviceSummary({...pc, gateway:true, info:{ip_forwarding:false}})).toContain('已关闭')
})
it('limits desktop actions to desktop platforms', () => {
  for (const os of ['Windows','macOS']) expect(desktopTarget({...pc, os})).toBe(true)
  for (const os of ['Linux','OpenWrt','iOS','Android','']) expect(desktopTarget({...pc, os, name:'Windows'})).toBe(false)
  expect(desktopTarget({...pc, info:{os_name:'Windows Server'}})).toBe(false)
  expect(desktopTarget({...pc, hardware:'cloud host'})).toBe(false)
})
it('only shows configured gateway LAN and deduplicates public addresses', () => {
  const d = {...pc, network:{is_gateway:true,lan_ips:['192.168.1.1'],public_ips:['203.0.113.2']},
    info:{public_ip:'203.0.113.2',local_ips:['192.168.1.2']}}
  expect(addresses(d)[1].values).toEqual([])
  expect(addresses({...d,gateway:true})[1].values).toEqual(d.network.lan_ips)
  expect(addresses(d)[3].values).toEqual([])
  expect(addresses({...d,info:{public_ip:'203.0.113.3'}})[3].values).toEqual(['203.0.113.3'])
})
