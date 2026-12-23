import { expect, it } from 'vitest'
import { cloudKernel, deviceKind, latencyTone } from './deviceKind'

it.each([
  ['macOS', '馒头Macmini', 'macMini'], ['Darwin', 'Mac 笔记本', 'laptop'],
  ['macOS', '工作站', 'mac'], ['Windows 11', 'MacBook', 'windows'],
  ['Debian GNU/Linux', 'web', 'linux'], ['Ubuntu', 'AWS EC2', 'cloudHost'],
  ['ImmortalWrt', 'home', 'router'], ['Linux', 'OpenWrt', 'router'],
  ['', 'xiaomi_15s_pro', 'android'], ['', 'iphone16-sim', 'phone'],
  ['iPadOS', 'studio', 'tablet'], ['Linux', 'Synology NAS', 'nas'],
  ['', 'shizheng', 'unknown']
])('classifies %s %s', (os, name, expected) => {
  expect(deviceKind({ os, name })).toBe(expected)
})

it('uses measured latency boundaries and preserves unavailable data', () => {
  expect([null, -1, NaN, 0, 150, 151, 400, 401].map(latencyTone))
    .toEqual(['none', 'none', 'none', 'good', 'good', 'fair', 'fair', 'slow'])
})

it('uses explicit cloud kernel flavours without assuming all Debian servers are cloud instances', () => {
  expect(cloudKernel('6.12.63+deb13-cloud-amd64')).toBe(true)
  expect(cloudKernel('6.8.0-1009-aws')).toBe(true)
  expect(cloudKernel('6.12.63+deb13-amd64')).toBe(false)
  expect(cloudKernel()).toBe(false)
  expect(deviceKind({ os: 'Debian GNU/Linux', hardware: 'cloud host Debian GNU/Linux', name: 'host' })).toBe('cloudHost')
})
