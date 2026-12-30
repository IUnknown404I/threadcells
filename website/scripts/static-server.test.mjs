import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { startStaticServer } from './static-server.mjs'

test('local preview serves complete videos and single byte ranges', async t => {
  const server = await startStaticServer({ basePath: '/threadcells' })
  t.after(() => server.close())
  for (const file of ['threadcells-demo.webm', 'threadcells-inbox.mp4']) {
    const video = await readFile(new URL(`../out/media/demo/${file}`, import.meta.url))
    const size = video.length
    const url = `${server.origin}/media/demo/${file}`
    const full = await fetch(url)
    assert.equal(full.status, 200)
    assert.equal(full.headers.get('accept-ranges'), 'bytes')
    assert.equal(Number(full.headers.get('content-length')), size)
    assert.deepEqual(Buffer.from(await full.arrayBuffer()), video)
    const head = await fetch(url, { method: 'HEAD' })
    assert.equal(head.status, 200)
    assert.equal(Number(head.headers.get('content-length')), size)
    assert.equal(head.body, null)
    for (const [range, from, to] of [
      ['bytes=0-0', 0, 0],
      ['bytes=12-39', 12, 39],
      [`bytes=${size - 5}-`, size - 5, size - 1],
      [`bytes=${size - 5}-${size + 10}`, size - 5, size - 1],
      ['bytes=-8', size - 8, size - 1],
      [`bytes=-${size + 1}`, 0, size - 1],
    ]) {
      for (const method of ['GET', 'HEAD']) {
        const response = await fetch(url, { method, headers: { range } })
        assert.equal(response.status, 206, range)
        assert.equal(response.headers.get('content-range'), `bytes ${from}-${to}/${size}`)
        assert.equal(Number(response.headers.get('content-length')), to - from + 1)
        if (method === 'HEAD') assert.equal(response.body, null)
        else assert.deepEqual(Buffer.from(await response.arrayBuffer()), video.subarray(from, to + 1))
      }
    }
    for (const range of [`bytes=${size}-`, 'bytes=4-2', 'bytes=-0', 'bytes=-', 'bytes=0-1,4-5']) {
      const response = await fetch(url, { headers: { range } })
      assert.equal(response.status, 416, range)
      assert.equal(response.headers.get('content-range'), `bytes */${size}`)
      assert.equal((await response.arrayBuffer()).byteLength, 0)
    }
  }
  const page = await fetch(server.origin, { headers: { range: 'bytes=0-1' } })
  assert.equal(page.status, 200)
  assert.equal(page.headers.has('content-range'), false)
  await page.arrayBuffer()
})
