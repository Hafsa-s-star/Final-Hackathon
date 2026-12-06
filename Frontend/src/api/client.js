import axios from 'axios'
import { resolveApiBase } from './api-base'

const configuredApiUrl = import.meta.env.VITE_API_URL?.trim()
const apiBase = resolveApiBase(configuredApiUrl, import.meta.env.PROD)

const api = axios.create({
  baseURL: apiBase,
  withCredentials: true,
})

export function getErrorMessage(error) {
  if (error.response?.status === 404) {
    const requestUrl = error.config?.url
      ? new URL(api.getUri(error.config), window.location.origin).toString()
      : apiBase
    return `API endpoint not found: ${error.config?.method?.toUpperCase() || 'GET'} ${requestUrl}. Check the API URL and server route.`
  }
  return error.response?.data?.message || error.message || 'Something went wrong. Please try again.'
}

export default api
