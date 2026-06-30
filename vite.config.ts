import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DATA_FILE = resolve(__dirname, 'data/planner.json')

// Only loopback hosts may talk to the local file store. This keeps the planner
// JSON readable/writable only from the machine running the server.
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])
const MAX_BODY_BYTES = 5 * 1024 * 1024  // 5 MB cap — guards against runaway/abusive POSTs

/** Extract the hostname from a `host:port` header or a full Origin URL. */
function hostnameOf(value: string | undefined): string | null {
  if (!value) return null
  try {
    const url = value.includes('://') ? new URL(value) : new URL(`http://${value}`)
    return url.hostname
  } catch {
    return null
  }
}

function isLoopback(host: string | null): boolean {
  return host !== null && LOOPBACK_HOSTS.has(host)
}

function fileStorePlugin() {
  const handle = (req: any, res: any, next: any) => {
    if (!req.url?.startsWith('/api/store')) { next(); return }

    // ── Origin / host guard (DNS-rebinding + cross-site CSRF defense) ──────────
    // The Host header must be loopback (blocks DNS-rebinding attacks). If an
    // Origin header is present it must also be loopback — browsers always send
    // Origin on cross-site POSTs, so this rejects a malicious page trying to
    // overwrite the planner via a forged request while the dev server runs.
    if (!isLoopback(hostnameOf(req.headers.host))) {
      res.statusCode = 403
      res.end('Forbidden: non-local host')
      return
    }
    const origin = req.headers.origin as string | undefined
    if (origin && !isLoopback(hostnameOf(origin))) {
      res.statusCode = 403
      res.end('Forbidden: cross-origin request')
      return
    }

    if (req.method === 'GET') {
      res.setHeader('Content-Type', 'application/json')
      res.end(existsSync(DATA_FILE) ? readFileSync(DATA_FILE, 'utf-8') : 'null')
    } else if (req.method === 'POST') {
      let body = ''
      let aborted = false
      req.on('data', (c: any) => {
        if (aborted) return
        body += c
        if (body.length > MAX_BODY_BYTES) {
          aborted = true
          res.statusCode = 413
          res.end('Payload too large')
          req.destroy()
        }
      })
      req.on('end', () => {
        if (aborted) return
        // Validate the body is well-formed JSON before touching disk, so a
        // garbage/corrupt request can never replace good planner data.
        try {
          JSON.parse(body)
        } catch {
          res.statusCode = 400
          res.setHeader('Content-Type', 'application/json')
          res.end('{"ok":false,"error":"invalid JSON"}')
          return
        }
        mkdirSync(resolve(__dirname, 'data'), { recursive: true })
        writeFileSync(DATA_FILE, body, 'utf-8')
        res.setHeader('Content-Type', 'application/json')
        res.end('{"ok":true}')
      })
    } else {
      res.statusCode = 405
      res.end()
    }
  }
  return {
    name: 'file-store',
    configureServer(s: any)        { s.middlewares.use(handle) },
    configurePreviewServer(s: any) { s.middlewares.use(handle) },
  }
}

export default defineConfig({
  plugins: [react(), fileStorePlugin()],
  test: {
    environment: 'jsdom',
    globals: true,
  },
})
