import { expect, test } from 'vitest'
import { resolveApiBase } from '../src/api/api-base.js'

test('production uses the same-origin API proxy regardless of Vite API configuration', () => {
  expect(resolveApiBase('https://api.example.com/api', true)).toBe('/api')
})

test('development honors the configured API origin', () => {
  expect(resolveApiBase('http://localhost:3000/api', false)).toBe('http://localhost:3000/api')
})
