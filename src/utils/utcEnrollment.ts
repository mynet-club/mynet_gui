import type { LocalUtcEnrollInstallPayload, LocalUtcStatus } from '../types/local'

interface EnrollmentDeps {
  createUtcEnrollCsr: (nodeId?: string) => Promise<{ csr_pem: string }>
  enrollClient: (input: { csr_pem: string; node_id?: string }) => Promise<LocalUtcEnrollInstallPayload>
  installUtcEnrollBundle: (bundle: LocalUtcEnrollInstallPayload) => Promise<LocalUtcStatus>
}

// Only public CSR data leaves the node. Forward only the local install contract.
export async function enrollUtcEndpoint(nodeId: string | undefined, deps: EnrollmentDeps) {
  const { csr_pem } = await deps.createUtcEnrollCsr(nodeId)
  const { certificate_pem, ca_pem, trust, material } = await deps.enrollClient({
    csr_pem,
    ...(nodeId ? { node_id: nodeId } : {})
  })
  const installed = await deps.installUtcEnrollBundle({ certificate_pem, ca_pem, trust, material })
  if (!installed.refs_ready) throw new Error('UTC 身份注册后本地引用仍不可用')
  return installed
}
