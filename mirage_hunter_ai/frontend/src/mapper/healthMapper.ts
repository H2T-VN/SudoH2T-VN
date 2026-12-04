import type { ConnectionState, HealthResponse } from '../types/api'

export const mapHealthToConnection = (response: HealthResponse): ConnectionState => ({
  status: response.status.toUpperCase() === 'UP' ? 'UP' : 'DOWN',
  label: response.status.toUpperCase() === 'UP' ? "Connected" : "Not available",
  detail: response.service,
})

export const unavailableConnection = (message: string): ConnectionState => ({
  status: 'DOWN',
  label: "Not available",
  detail: message,
})
