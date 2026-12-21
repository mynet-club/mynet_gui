import { expect, it } from 'vitest'
import { recognizedOS, validNodeType } from './nodeDefaults'

it('accepts only nonempty eight-bit node masks', () => {
  for (const mask of [0, -1, 256, 1.2, NaN]) expect(validNodeType(mask)).toBe(false)
  for (const mask of [1, 4, 128, 255]) expect(validNodeType(mask)).toBe(true)
})

it('recognizes only supported target platforms', () => {
  expect(recognizedOS('linux/arm64')).toBe('linux')
  expect(recognizedOS('OpenWrt')).toBe('openwrt')
  expect(recognizedOS('iOS')).toBe('ios')
  expect(recognizedOS('android/arm64')).toBe('android')
  for (const os of ['', 'darwin', 'windows', 'linux-like']) expect(recognizedOS(os)).toBe('')
})
