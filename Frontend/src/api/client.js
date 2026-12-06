import axios from 'axios'

function normalizeApiBase(value) {
  const withoutTrailingSlashes = value.trim().replace(/\/+$/, '')
  const withoutApiSuffix = withoutTrailingSlashes.replace(/(?:\/api)+$/i, '')
  return `${withoutApiSuffix}/api`
}

const configuredApiUrl = import.meta.env.VITE_API_URL?.trim()
const configuredLocalApi = /^(?:https?:\/\/)?(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/i.test(configuredApiUrl || '')
if (import.meta.env.PROD && configuredLocalApi) {
  console.warn('VITE_API_URL points to localhost in production; using the same-origin /api proxy instead.')
}
const apiBase = normalizeApiBase(
  configuredApiUrl && !configuredLocalApi
    ? configuredApiUrl
    : import.meta.env.PROD ? '/api' : 'http://localhost:3000',
)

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
