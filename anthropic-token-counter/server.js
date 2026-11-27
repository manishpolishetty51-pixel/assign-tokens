// Production backend (Render): serves api/*.js handlers with CORS for the Vercel frontend.
// ALLOWED_ORIGIN: comma-separated list of allowed frontend origins (e.g. https://my-app.vercel.app)
import http from 'node:http'
import { pathToFileURL } from 'node:url'
import path from 'node:path'

const PORT = Number(process.env.PORT) || 3001
const allowed = (process.env.ALLOWED_ORIGIN || '*').split(',').map((s) => s.trim().replace(/\/$/, ''))

const server = http.createServer(async (req, res) => {
  res.status = (code) => {
    res.statusCode = code
    return res
  }
  res.json = (data) => {
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(data))
  }

  const origin = req.headers.origin
  if (allowed.includes('*')) res.setHeader('Access-Control-Allow-Origin', '*')
  else if (origin && allowed.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') return res.status(204).end()

  const url = (req.url || '').split('?')[0]
  if (url === '/' || url === '/health') return res.status(200).json({ ok: true })

  const name = url.replace(/^\/api\//, '')
  if (!url.startsWith('/api/') || !/^[\w-]+$/.test(name)) return res.status(404).json({ error: 'Not found.' })

  try {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > 100_000) return res.status(413).json({ error: 'Payload too large.' })
      chunks.push(chunk)
    }
    const raw = Buffer.concat(chunks).toString()
    try {
      req.body = raw ? JSON.parse(raw) : {}
    } catch {
      req.body = {}
    }

    const file = pathToFileURL(path.resolve('api', `${name}.js`)).href
    const { default: handler } = await import(file)
    await handler(req, res)
  } catch (err) {
    console.error(err)
    if (!res.headersSent) res.status(500).json({ error: 'Internal error.' })
  }
})

server.listen(PORT, () => console.log(`API server listening on ${PORT}`))
