import { spawn } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createTutorHandler } from './tutor-server.mjs'

const host = '127.0.0.1'
const port = 4173
const origin = 'http://' + host + ':' + port
const health = 'kaoyan-learning-app/v1'
const launch = process.argv.includes('--launch')
const isolatedTest = !launch && Boolean(process.send) && process.argv.includes('--e2e')
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8', '.py': 'text/plain; charset=utf-8',
}

function openBrowser() {
  const commands = process.platform === 'win32'
    ? ['cmd.exe', ['/d', '/c', 'start', '""', origin + '/']]
    : process.platform === 'darwin' ? ['open', [origin + '/']] : ['xdg-open', [origin + '/']]
  const child = spawn(commands[0], commands[1], { stdio: 'ignore', windowsHide: true })
  child.on('error', () => console.log('请在浏览器打开 ' + origin + '/'))
  child.unref()
}

async function alreadyRunning() {
  try {
    const response = await fetch(origin + '/__health', { signal: AbortSignal.timeout(1400), redirect: 'error' })
    return response.ok && response.headers.get('x-learning-app') === health && await response.text() === health + '\n'
  } catch {
    return false
  }
}

async function start() {
  if (launch && await alreadyRunning()) {
    openBrowser()
    return
  }

  let root
  try {
    root = await realpath(fileURLToPath(new URL('../dist/', import.meta.url)))
    if (!(await stat(resolve(root, 'index.html'))).isFile()) throw new Error('Missing index')
  } catch {
    console.error('找不到 dist/index.html。请先在 learning-app 运行 npm run build。')
    process.exitCode = 1
    return
  }

  function inside(file) {
    const path = relative(root, file)
    return Boolean(path && !isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep))
  }

  const tutorShutdown = new AbortController()
  const handleTutor = createTutorHandler({ signal: tutorShutdown.signal })
  const server = createServer(async (request, response) => {
    const reply = (status, body) => {
      response.writeHead(status, { 'Content-Type': mime['.txt'], 'Cache-Control': 'no-store' })
      response.end(request.method === 'HEAD' ? undefined : body)
    }
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Referrer-Policy', 'same-origin')
    response.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'")
    if (handleTutor(request, response)) return
    const localHost = host + ':' + request.socket.localPort
    if (request.headers.host !== localHost) { reply(421, 'Use http://' + localHost); return }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.setHeader('Allow', 'GET, HEAD')
      reply(405, 'Method not allowed')
      return
    }
    let path
    try {
      path = decodeURIComponent((request.url ?? '').split('?', 1)[0])
    } catch {
      reply(400, 'Invalid URL')
      return
    }
    if (!path.startsWith('/') || /[\\:\x00-\x1f\x7f#?]/.test(path) || path.split('/').some((part, i) => i > 0 && (part === '.' || part === '..' || /[ .]$/.test(part)))) {
      reply(400, 'Invalid path')
      return
    }
    if (path === '/__health') {
      response.setHeader('X-Learning-App', health)
      reply(200, health + '\n')
      return
    }
    const candidate = resolve(root, '.' + (path === '/' ? '/index.html' : path))
    if (!inside(candidate)) { reply(404, 'Not found'); return }
    try {
      const file = await realpath(candidate)
      if (!inside(file)) { reply(404, 'Not found'); return }
      const metadata = await stat(file)
      if (!metadata.isFile()) { reply(404, 'Not found'); return }
      response.writeHead(200, {
        'Content-Type': mime[extname(file).toLowerCase()] ?? 'application/octet-stream',
        'Content-Length': metadata.size,
        'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      })
      if (request.method === 'HEAD') { response.end(); return }
      const stream = createReadStream(file)
      stream.on('error', () => response.destroy())
      response.on('close', () => stream.destroy())
      stream.pipe(response)
    } catch {
      if (!response.headersSent) reply(404, 'Not found')
      else response.destroy()
    }
  })

  server.on('error', async (error) => {
    if (error.code === 'EADDRINUSE' && launch && await alreadyRunning()) { openBrowser(); return }
    if (error.code === 'EADDRINUSE') {
      console.error('无法启动。端口 4173 已被占用。请关闭占用该端口的程序，保留固定学习地址。')
    } else {
      console.error('无法启动本地服务：' + error.message)
    }
    process.exitCode = 1
  })
  server.listen(isolatedTest ? 0 : port, host, () => {
    const activeOrigin = 'http://' + host + ':' + server.address().port
    console.log('学习站已启动 ' + activeOrigin + '/ （Ctrl+C 停止）')
    if (isolatedTest) process.send({ origin: activeOrigin })
    else if (launch) openBrowser()
  })
  const stop = () => {
    tutorShutdown.abort()
    if (server.listening) server.close()
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  process.on('disconnect', stop)
}

await start()
