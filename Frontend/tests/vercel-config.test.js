import { readFile } from 'node:fs/promises'
import { expect, test } from 'vitest'

test('Vercel proxies API calls before serving the SPA entry point', async () => {
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'))
  expect(config.rewrites[0]).toEqual({
    source: '/api/:path*',
    destination: 'https://final-hackathon-8gsy.vercel.app/api/:path*',
  })
  expect(config.rewrites).toContainEqual({
    source: '/(.*)',
    destination: '/index.html',
  })
})
