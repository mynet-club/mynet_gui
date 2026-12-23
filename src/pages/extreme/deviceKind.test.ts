import { expect, it } from 'vitest'
import { deviceKind, latencyTone } from './deviceKind'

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
