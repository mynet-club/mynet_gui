import { describe, expect, it, vi } from 'vitest'
import { enrollUtcEndpoint } from '../utcEnrollment'

function fixture(ready: boolean) {
  return {
    createUtcEnrollCsr: vi.fn(async () => ({ csr_pem: 'test-csr' })),
    enrollClient: vi.fn(async () => ({
      transport_id: '12',
      certificate_pem: 'test-cert',
      ca_pem: 'test-ca',
      trust: { core_public_key: 'test' },
      material: {
        url: 'ctrl.example:443', server_pin: 'a', edge_pin: 'a', core_ticket_public: 'b',
        issuer: 'core', key_id: 'test', relay_pin: 'c', relay_public: 'd'
      }
    })),
    installUtcEnrollBundle: vi.fn(async () => ({
      enabled: false, configured: false, refs_ready: ready,
      running: false, edge_candidates: [], peers: []
    }))
  }
}

describe('UTC enrollment', () => {
  it('binds a local CSR to the selected device and installs only the local bundle', async () => {
    const deps = fixture(true)
    await enrollUtcEndpoint('12', deps)
    expect(deps.createUtcEnrollCsr).toHaveBeenCalledWith('12')
    expect(deps.enrollClient).toHaveBeenCalledWith({ node_id: '12', csr_pem: 'test-csr' })
    expect(deps.installUtcEnrollBundle).toHaveBeenCalledWith({
      certificate_pem: 'test-cert', ca_pem: 'test-ca',
      trust: expect.any(Object), material: expect.any(Object)
    })
  })

  it('does not proceed with missing references', async () => {
    await expect(enrollUtcEndpoint('12', fixture(false))).rejects.toThrow('本地引用仍不可用')
  })
})
