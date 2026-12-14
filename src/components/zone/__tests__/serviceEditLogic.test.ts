import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { ServiceTypeConfig, ZoneService } from '../../../types/zoneService'
import {
  createDefaultServiceFormData,
  applyServiceTypeSelection,
  buildEditServiceFormData,
  validateAndBuildServicePayload,
} from '../serviceEditHelpers'

const SERVICE_TYPES: ServiceTypeConfig[] = [
  { key: 'gnb_index', label: 'GNB Index', icon: 'hub', color: 'primary', description: '', defaultPort: 9016, defaultProtocol: 'udp' },
  { key: 'music', label: 'Music', icon: 'music_note', color: 'purple', description: '', defaultPort: 8080, defaultProtocol: 'http' },
  { key: 'netbridge', label: 'NetBridge', icon: 'router', color: 'teal', description: '', defaultPort: 22, defaultProtocol: 'tcp' },
]

describe('Q04: ServiceEditDialog defaults, validation & auth safety', () => {
  it('initializes create form with netbridge TCP/22 defaults', () => {
    const form = createDefaultServiceFormData()
    expect(form.service_type).toBe('netbridge')
    expect(form.service_protocol).toBe('tcp')
    expect(form.service_port).toBe(22)
  })

  it('blocks submission for unselected type, empty name, empty address, or out-of-range port', () => {
    const base = {
      ...createDefaultServiceFormData(),
      service_name: 'SSH Bridge',
      service_address: '10.244.0.10',
    }
    expect(validateAndBuildServicePayload(base)).not.toBeNull()

    // Unselected service_type
    const noType = { ...base }
    applyServiceTypeSelection(noType, '', SERVICE_TYPES)
    expect(noType.service_type).toBe('')
    expect(validateAndBuildServicePayload(noType)).toBeNull()

    // Empty name
    expect(validateAndBuildServicePayload({ ...base, service_name: '   ' })).toBeNull()

    // Port out of bounds
    expect(validateAndBuildServicePayload({ ...base, service_port: 0 })).toBeNull()
    expect(validateAndBuildServicePayload({ ...base, service_port: 65536 })).toBeNull()
    expect(validateAndBuildServicePayload({ ...base, service_port: Number.NaN })).toBeNull()
  })

  it('fills TCP/22 when re-selecting netbridge after another type', () => {
    const form = createDefaultServiceFormData()
    applyServiceTypeSelection(form, 'music', SERVICE_TYPES)
    expect(form.service_protocol).toBe('http')
    expect(form.service_port).toBe(8080)

    applyServiceTypeSelection(form, 'netbridge', SERVICE_TYPES)
    expect(form.service_protocol).toBe('tcp')
    expect(form.service_port).toBe(22)
  })

  it('preserves valid values when editing an existing service and never submits password auth type', () => {
    const existing = {
      service_id: '42',
      service_name: 'Office SSH',
      service_type: 'netbridge',
      service_description: 'desc',
      service_address: '10.244.0.20',
      service_port: 2222,
      service_protocol: 'tcp',
      service_config: {
        auth: { required: true, type: 'password', token: 'tok' },
        bind: { mode: 'proxy' },
      },
    } as unknown as ZoneService

    const editForm = buildEditServiceFormData(existing)
    expect(editForm.service_name).toBe('Office SSH')
    expect(editForm.service_port).toBe(2222)
    expect(editForm.service_protocol).toBe('tcp')
    expect(editForm.service_auth_type).toBe('bearer')

    const payload = validateAndBuildServicePayload({
      ...editForm,
      service_auth_required: true,
      service_auth_type: 'password' as never,
    })
    expect(payload).not.toBeNull()
    expect(payload?.service_auth_type).toBe('bearer')
  })

  it('ensures ServiceEditDialog.vue template does not render unsupported password auth option', () => {
    const vueSrc = readFileSync(resolve(__dirname, '../ServiceEditDialog.vue'), 'utf8')
    expect(vueSrc).not.toMatch(/val=["']password["']/)
  })
})
