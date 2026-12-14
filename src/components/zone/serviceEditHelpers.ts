import type {
  BindMode,
  CreateZoneServiceRequest,
  ServiceType,
  ServiceTypeConfig,
  ZoneService,
} from '../../types/zoneService'

export type ServiceEditFormData = CreateZoneServiceRequest & {
  service_id?: number
  service_address?: string
  node_id?: string | number
  bind_mode?: BindMode
  service_auth_username?: string
  service_auth_password?: string
}

export function createDefaultServiceFormData(): ServiceEditFormData {
  return {
    service_name: '',
    service_type: 'netbridge',
    service_description: '',
    service_address: '',
    service_port: 22,
    service_protocol: 'tcp',
    service_auth_required: false,
    service_auth_type: 'bearer',
    service_auth_token: '',
    bind_mode: 'direct',
    service_auth_username: '',
    service_auth_password: '',
  }
}

export function normalizeServiceAuthType(
  authRequired: boolean,
  rawAuthType: unknown
): CreateZoneServiceRequest['service_auth_type'] {
  if (!authRequired) return 'none'
  return rawAuthType === 'basic' ? 'basic' : 'bearer'
}

export function buildEditServiceFormData(service: ZoneService): ServiceEditFormData {
  const serviceConfig = (service as unknown as { service_config?: Record<string, Record<string, unknown>> }).service_config || {}
  const authConfig = serviceConfig.auth || {}
  const bindConfig = serviceConfig.bind || {}
  const authRequired = Boolean(authConfig.required)
  const rawAuthType = authConfig.type
  const normalizedAuthType = rawAuthType === 'basic' || rawAuthType === 'bearer'
    ? rawAuthType
    : (authRequired ? 'bearer' : 'none')

  const rawNodeId = (service as unknown as { node_id?: string | number }).node_id
  return {
    service_id: parseInt(String(service.service_id), 10) || 0,
    service_name: service.service_name,
    service_type: service.service_type,
    service_description: service.service_description || '',
    service_address: service.service_address,
    service_port: service.service_port,
    service_protocol: service.service_protocol,
    service_auth_required: authRequired,
    service_auth_type: normalizedAuthType,
    service_auth_token: String(authConfig.token || ''),
    ...(rawNodeId !== undefined ? { node_id: rawNodeId } : {}),
    bind_mode: String(
      bindConfig.mode || (service as unknown as { bind_mode?: string }).bind_mode || 'direct'
    ) as BindMode,
    service_auth_username: String(authConfig.username || ''),
    service_auth_password: String(authConfig.password || ''),
  }
}

export function applyServiceTypeSelection(
  form: ServiceEditFormData,
  serviceType: string,
  serviceTypes: readonly ServiceTypeConfig[]
): void {
  if (!serviceType) {
    form.service_type = '' as unknown as ServiceType
    return
  }
  form.service_type = serviceType as ServiceType
  const typeConfig = serviceTypes.find(t => t.key === serviceType)
  if (typeConfig) {
    form.service_port = typeConfig.defaultPort
    form.service_protocol = typeConfig.defaultProtocol
  }
}

export function validateAndBuildServicePayload(form: ServiceEditFormData): ServiceEditFormData | null {
  const authRequired = form.bind_mode === 'public' ? true : Boolean(form.service_auth_required)
  const serviceName = String(form.service_name || '').trim()
  const serviceAddress = String(form.service_address || '').trim()
  const serviceType = String(form.service_type || '').trim()
  const serviceProtocol = String(form.service_protocol || '').trim()
  if (!serviceName || !serviceAddress || !serviceType || !serviceProtocol) {
    return null
  }

  const portNumber = Number(form.service_port)
  if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
    return null
  }

  return {
    ...form,
    service_name: serviceName,
    service_address: serviceAddress,
    service_type: serviceType as ServiceType,
    service_protocol: serviceProtocol as CreateZoneServiceRequest['service_protocol'],
    service_port: portNumber,
    service_auth_required: authRequired,
    service_auth_type: normalizeServiceAuthType(authRequired, form.service_auth_type),
  }
}
