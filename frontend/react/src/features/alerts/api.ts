import { api } from '../auth/api'
import type { Alert, AlertPayload, AlertTestResult } from './types'

/**
 * Alert API client. One function per endpoint in contract B.2
 * (audits/2026-09-27-api-designer-contract.md:696-703). Every response is read
 * through the `{ data: … }` envelope (contract:83).
 */

export async function fetchAlerts(): Promise<Alert[]> {
  const response = await api.get('/alerts')
  return response.data.data
}

export async function createAlert(payload: AlertPayload): Promise<Alert> {
  const response = await api.post('/alerts', payload)
  return response.data.data
}

export async function updateAlert(id: string, payload: Partial<AlertPayload>): Promise<Alert> {
  const response = await api.patch(`/alerts/${encodeURIComponent(id)}`, payload)
  return response.data.data
}

export async function deleteAlert(id: string): Promise<void> {
  await api.delete(`/alerts/${encodeURIComponent(id)}`)
}

/** Evaluates the alert against the current cached price without sending mail (contract:725). */
export async function testAlert(id: string): Promise<AlertTestResult> {
  const response = await api.post(`/alerts/${encodeURIComponent(id)}/test`)
  return response.data.data
}
