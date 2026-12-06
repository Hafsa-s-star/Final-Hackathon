import { readFile } from 'node:fs/promises'
import { expect, test } from 'vitest'

test('Vercel serves the SPA entry point for client-side routes', async () => {
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'))
  expect(config.rewrites).toContainEqual({
    source: '/(.*)',
    destination: '/index.html',
  })
})
