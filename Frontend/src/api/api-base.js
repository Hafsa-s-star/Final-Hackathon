function normalizeApiBase(value) {
  const withoutTrailingSlashes = value.trim().replace(/\/+$/, '')
  const withoutApiSuffix = withoutTrailingSlashes.replace(/(?:\/api)+$/i, '')
  return `${withoutApiSuffix}/api`
}

function resolveApiBase(configuredApiUrl, isProduction) {
  return normalizeApiBase(isProduction ? '/api' : configuredApiUrl || 'http://localhost:3000')
}

export { resolveApiBase }
