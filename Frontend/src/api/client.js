import axios from 'axios'

function normalizeApiBase(value) {
  const withoutTrailingSlashes = value.trim().replace(/\/+$/, '')
  const withoutApiSuffix = withoutTrailingSlashes.replace(/(?:\/api)+$/i, '')
  return `${withoutApiSuffix}/api`
}

const configuredApiUrl = import.meta.env.VITE_API_URL?.trim()
const apiBase = normalizeApiBase(configuredApiUrl || 'http://localhost:3000')

const api = axios.create({
  baseURL: apiBase,
  withCredentials: true,
})

export function getErrorMessage(error) {
  if (error.response?.status === 404) {
    const requestUrl = error.config?.url
      ? new URL(error.config.url, error.config.baseURL || apiBase).toString()
      : apiBase
    return `API endpoint not found: ${error.config?.method?.toUpperCase() || 'GET'} ${requestUrl}. Check the API URL and server route.`
  }
  return error.response?.data?.message || error.message || 'Something went wrong. Please try again.'
}

export default api
