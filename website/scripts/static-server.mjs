import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createGzip } from 'node:zlib'

const websiteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outRoot = path.join(websiteRoot, 'out')

const types = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mp4': 'video/mp4',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webm': 'video/webm',
  '.webp': 'image/webp',
  '.xml': 'application/xml; charset=utf-8',
  '.woff2': 'font/woff2',
}

const existingFile = async (candidate) => {
  try {
    return (await stat(candidate)).isFile() ? candidate : null
  } catch {
    return null
  }
}

async function serveVideo(request, response, file, contentType) {
  const { size } = await stat(file)
  const headers = {
    'accept-ranges': 'bytes',
    'content-type': contentType,
    'cache-control': 'public, max-age=300',
  }
  let start = 0
  let end = size - 1
  const range = request.headers.range
  if (range !== undefined) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(range.trim())
    // The local player requests one interval at a time, including suffixes.
    if (match) {
      const [, from, to] = match
      start = from ? Number(from) : Math.max(0, size - Number(to))
      if (from && to) end = Math.min(end, Number(to))
    }
    if (!match || start > end) {
      response.writeHead(416, { ...headers, 'content-range': `bytes */${size}`, 'content-length': 0 }).end()
      return
    }
    headers['content-range'] = `bytes ${start}-${end}/${size}`
  }
  response.writeHead(range === undefined ? 200 : 206, { ...headers, 'content-length': end - start + 1 })
  if (request.method === 'HEAD' || !size) {
    response.end()
    return
  }
  const stream = createReadStream(file, { start, end })
  response.on('close', () => stream.destroy())
  stream.on('error', error => response.destroy(error))
  stream.pipe(response)
}

export async function startStaticServer({ basePath = '' } = {}) {
  const normalizedBase = basePath === '/' ? '' : basePath.replace(/\/$/, '')
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost')
    if (normalizedBase && !(url.pathname === normalizedBase || url.pathname.startsWith(`${normalizedBase}/`))) {
      response.writeHead(404).end('Not found')
      return
    }
    let relativeUrl
    try {
      relativeUrl = decodeURIComponent(normalizedBase ? url.pathname.slice(normalizedBase.length) || '/' : url.pathname)
    } catch {
      response.writeHead(400).end('Bad request')
      return
    }
    if (relativeUrl.includes('\0') || relativeUrl.includes('\\') || relativeUrl.split('/').includes('..')) {
      response.writeHead(400).end('Bad request')
      return
    }
    const requested = path.join(outRoot, relativeUrl)
    const file = await existingFile(requested)
      || await existingFile(path.join(requested, 'index.html'))
      || await existingFile(`${requested}.html`)
      || await existingFile(path.join(outRoot, '404.html'))
    if (!file) {
      response.writeHead(404).end('Not found')
      return
    }
    const extension = path.extname(file).toLowerCase()
    const contentType = types[extension] || 'application/octet-stream'
    if (contentType.startsWith('video/') && (request.method === 'GET' || request.method === 'HEAD')) {
      await serveVideo(request, response, file, contentType)
      return
    }
    const compress = /^(text\/|application\/(javascript|json|xml))/.test(contentType)
      && request.headers['accept-encoding']?.includes('gzip')
    response.writeHead(file.endsWith('404.html') ? 404 : 200, {
      'content-type': contentType,
      'cache-control': 'public, max-age=300',
      ...(compress ? { 'content-encoding': 'gzip', vary: 'accept-encoding' } : {}),
    })
    const stream = createReadStream(file)
    if (compress) stream.pipe(createGzip()).pipe(response)
    else stream.pipe(response)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Static server did not bind')
  return {
    origin: `http://127.0.0.1:${address.port}${normalizedBase}`,
    close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  }
}
