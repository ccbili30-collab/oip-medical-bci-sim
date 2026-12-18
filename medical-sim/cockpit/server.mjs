// Zero-dependency Node.js MQTT 3.1.1 over WebSocket Broker (ws://127.0.0.1:9001)
// + Medical BCI & Neuro-Rehab Digital Twin Command Center HTTP/SSE Server (http://127.0.0.1:5178)
//
// Speaks the exact MQTT 3.1.1 subset used by Open Industry Project (src/plc/link/mqttClient.ts):
//   CONNECT -> CONNACK, SUBSCRIBE -> SUBACK, PUBLISH <->, PINGREQ -> PINGRESP, DISCONNECT + LWT will.

import http from 'node:http'
import crypto from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
import { join, extname, resolve } from 'node:path'

const MQTT_WS_PORT = Number(process.env.BCI_MQTT_PORT || 9001)
const HTTP_PORT = Number(process.env.BCI_HTTP_PORT || 5178)
const COCKPIT_DIR = import.meta.dirname
const REPO_ROOT = resolve(COCKPIT_DIR, '..', '..')
const SHOTS_DIR = join(REPO_ROOT, 'public', 'medical-demos', 'media')

// ---------------- RFC 6455 Minimal Binary WebSocket Frame Codec ----------------
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'

function encodeWsFrame(payload, opcode = 0x02) {
  const len = payload.length
  let header
  if (len < 126) {
    header = Buffer.from([0x80 | opcode, len])
  } else if (len < 65536) {
    header = Buffer.alloc(4)
    header[0] = 0x80 | opcode
    header[1] = 126
    header.writeUInt16BE(len, 2)
  } else {
    header = Buffer.alloc(10)
    header[0] = 0x80 | opcode
    header[1] = 127
    header.writeBigUInt64BE(BigInt(len), 2)
  }
  return Buffer.concat([header, payload])
}

class WsDecoder {
  constructor() {
    this.buf = Buffer.alloc(0)
  }
  push(chunk) {
    this.buf = Buffer.concat([this.buf, chunk])
    const frames = []
    while (this.buf.length >= 2) {
      const b0 = this.buf[0]
      const b1 = this.buf[1]
      const opcode = b0 & 0x0f
      const masked = (b1 & 0x80) !== 0
      let len = b1 & 0x7f
      let off = 2
      if (len === 126) {
        if (this.buf.length < 4) break
        len = this.buf.readUInt16BE(2)
        off = 4
      } else if (len === 127) {
        if (this.buf.length < 10) break
        len = Number(this.buf.readBigUInt64BE(2))
        off = 10
      }
      const need = off + (masked ? 4 : 0) + len
      if (this.buf.length < need) break
      let data
      if (masked) {
        const mask = this.buf.subarray(off, off + 4)
        data = Buffer.alloc(len)
        for (let i = 0; i < len; i++) data[i] = this.buf[off + 4 + i] ^ mask[i & 3]
      } else {
        data = Buffer.from(this.buf.subarray(off, off + len))
      }
      this.buf = this.buf.subarray(need)
      frames.push({ opcode, data })
    }
    return frames
  }
}

// ---------------- MQTT 3.1.1 Packet Codec & Broker State ----------------
function encodeVarLen(n) {
  const out = []
  let rest = n
  do {
    let b = rest & 0x7f
    rest >>>= 7
    if (rest > 0) b |= 0x80
    out.push(b)
  } while (rest > 0)
  return Buffer.from(out)
}

function encodeMqttStr(s) {
  const b = Buffer.from(s, 'utf8')
  const h = Buffer.alloc(2)
  h.writeUInt16BE(b.length, 0)
  return Buffer.concat([h, b])
}

function buildPublish(topic, payloadText, retain = false) {
  const body = Buffer.concat([encodeMqttStr(topic), Buffer.from(String(payloadText), 'utf8')])
  const head = Buffer.concat([Buffer.from([(3 << 4) | (retain ? 1 : 0)]), encodeVarLen(body.length)])
  return Buffer.concat([head, body])
}

function readMqttStr(buf, off) {
  if (off + 2 > buf.length) return null
  const len = buf.readUInt16BE(off)
  if (off + 2 + len > buf.length) return null
  return { str: buf.subarray(off + 2, off + 2 + len).toString('utf8'), next: off + 2 + len }
}

function topicMatches(filter, topic) {
  const f = filter.split('/')
  const t = topic.split('/')
  for (let i = 0; i < f.length; i++) {
    if (f[i] === '#') return true
    if (i >= t.length) return false
    if (f[i] !== '+' && f[i] !== t[i]) return false
  }
  return f.length === t.length
}

const clients = new Set()
const retained = new Map() // topic -> string payload
const sseListeners = new Set()
const eventLog = []

function pushLog(kind, msg) {
  const entry = { ts: new Date().toISOString().slice(11, 23), kind, msg }
  eventLog.push(entry)
  if (eventLog.length > 80) eventLog.shift()
  broadcastSse('log', entry)
}

function broadcastSse(event, data) {
  const wire = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  for (const res of sseListeners) {
    try {
      res.write(wire)
    } catch {
      sseListeners.delete(res)
    }
  }
}

function publishToBroker(topic, payload, retain = false, source = 'broker') {
  if (retain) {
    if (payload === '') retained.delete(topic)
    else retained.set(topic, payload)
  }
  const pkt = encodeWsFrame(buildPublish(topic, payload, false), 0x02)
  for (const c of clients) {
    for (const f of c.subs) {
      if (topicMatches(f, topic)) {
        try {
          c.socket.write(pkt)
        } catch {}
        break
      }
    }
  }
  broadcastSse('mqtt', { topic, payload, source })
}

// ---------------- WebSocket-MQTT Server (:9001) ----------------
const mqttHttpServer = http.createServer((_req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' })
  res.end('OIP Medical BCI MQTT-over-WebSocket Broker active on ws://127.0.0.1:' + MQTT_WS_PORT + '\n')
})

mqttHttpServer.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key']
  if (!key) {
    socket.destroy()
    return
  }
  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64')
  const protoHeader = req.headers['sec-websocket-protocol'] || ''
  const chosenProto = protoHeader
    .split(',')
    .map((s) => s.trim())
    .find((p) => p === 'mqtt' || p === 'mqttv3.1')
  const headers = [
    'HTTP/1.1 101 Switching Protocols',
    'Upgrade: websocket',
    'Connection: Upgrade',
    `Sec-WebSocket-Accept: ${accept}`,
  ]
  if (chosenProto) headers.push(`Sec-WebSocket-Protocol: ${chosenProto}`)
  socket.write(headers.join('\r\n') + '\r\n\r\n')

  const client = {
    id: 'anon-' + Math.random().toString(16).slice(2, 8),
    socket,
    subs: new Set(),
    will: null,
    cleanClose: false,
    ws: new WsDecoder(),
    mqttBuf: Buffer.alloc(0),
  }
  clients.add(client)

  const handleMqttBytes = (bytes) => {
    client.mqttBuf = Buffer.concat([client.mqttBuf, bytes])
    while (client.mqttBuf.length >= 2) {
      let len = 0
      let used = 0
      let whole = false
      while (1 + used < client.mqttBuf.length && used < 4) {
        const b = client.mqttBuf[1 + used]
        len += (b & 0x7f) * 2 ** (7 * used)
        used++
        if ((b & 0x80) === 0) {
          whole = true
          break
        }
      }
      if (!whole) break
      const start = 1 + used
      if (start + len > client.mqttBuf.length) break
      const first = client.mqttBuf[0]
      const type = first >> 4
      const flags = first & 0x0f
      const body = client.mqttBuf.subarray(start, start + len)
      client.mqttBuf = client.mqttBuf.subarray(start + len)

      if (type === 1) {
        // CONNECT
        const proto = readMqttStr(body, 0)
        if (!proto) continue
        const cFlags = body[proto.next + 1]
        let pos = proto.next + 4
        const cid = readMqttStr(body, pos)
        if (cid) {
          client.id = cid.str || client.id
          pos = cid.next
        }
        if (cFlags & 0x04) {
          const wt = readMqttStr(body, pos)
          if (wt) {
            const wp = readMqttStr(body, wt.next)
            if (wp) {
              client.will = { topic: wt.str, payload: wp.str, retain: !!(cFlags & 0x20) }
              pos = wp.next
            }
          }
        }
        socket.write(encodeWsFrame(Buffer.from([0x20, 0x02, 0x00, 0x00]), 0x02))
        pushLog('connect', `OIP client connected: ${client.id}`)
        broadcastSse('clients', { count: clients.size })
      } else if (type === 3) {
        // PUBLISH (QoS 0/1)
        const qos = (flags >> 1) & 0x03
        const retain = (flags & 0x01) !== 0
        const t = readMqttStr(body, 0)
        if (!t) continue
        let pos = t.next
        let pktId = 0
        if (qos > 0) {
          pktId = body.readUInt16BE(pos)
          pos += 2
        }
        const payload = body.subarray(pos).toString('utf8')
        publishToBroker(t.str, payload, retain, client.id)
        if (qos === 1) {
          socket.write(encodeWsFrame(Buffer.from([0x40, 0x02, pktId >> 8, pktId & 0xff]), 0x02))
        }
      } else if (type === 8) {
        // SUBSCRIBE
        if (body.length < 2) continue
        const pktId = body.readUInt16BE(0)
        let pos = 2
        const granted = []
        while (pos < body.length) {
          const f = readMqttStr(body, pos)
          if (!f) break
          pos = f.next + 1
          client.subs.add(f.str)
          granted.push(0x00)
          // Send matching retained messages immediately
          for (const [rt, rp] of retained.entries()) {
            if (topicMatches(f.str, rt)) {
              socket.write(encodeWsFrame(buildPublish(rt, rp, true), 0x02))
            }
          }
        }
        const suback = Buffer.concat([Buffer.from([0x90]), encodeVarLen(2 + granted.length), Buffer.from([pktId >> 8, pktId & 0xff, ...granted])])
        socket.write(encodeWsFrame(suback, 0x02))
      } else if (type === 12) {
        // PINGREQ -> PINGRESP
        socket.write(encodeWsFrame(Buffer.from([0xd0, 0x00]), 0x02))
      } else if (type === 14) {
        // DISCONNECT
        client.cleanClose = true
        socket.end()
      }
    }
  }

  socket.on('data', (chunk) => {
    for (const f of client.ws.push(chunk)) {
      if (f.opcode === 0x08) {
        socket.end()
        return
      }
      if (f.opcode === 0x09) {
        socket.write(encodeWsFrame(f.data, 0x0a))
        continue
      }
      if (f.opcode === 0x02 || f.opcode === 0x01 || f.opcode === 0x00) {
        handleMqttBytes(f.data)
      }
    }
  })

  const cleanup = () => {
    if (!clients.has(client)) return
    clients.delete(client)
    if (!client.cleanClose && client.will) {
      publishToBroker(client.will.topic, client.will.payload, client.will.retain, 'lwt')
    }
    pushLog('disconnect', `Client disconnected: ${client.id}`)
    broadcastSse('clients', { count: clients.size })
  }
  socket.on('close', cleanup)
  socket.on('error', cleanup)
})

// ---------------- Clinical Cockpit HTTP + SSE Server (:5178) ----------------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.svg': 'image/svg+xml',
}

const cockpitServer = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${HTTP_PORT}`)
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  if (url.pathname === '/api/state' && req.method === 'GET') {
    const tags = {}
    for (const [k, v] of retained.entries()) tags[k] = v
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ mqttWsUrl: `ws://127.0.0.1:${MQTT_WS_PORT}`, clients: clients.size, tags, logs: eventLog.slice(-30) }))
    return
  }

  if (url.pathname === '/api/events' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    })
    res.write(`event: init\ndata: ${JSON.stringify({ clients: clients.size, tags: Object.fromEntries(retained), logs: eventLog.slice(-30) })}\n\n`)
    sseListeners.add(res)
    req.on('close', () => sseListeners.delete(res))
    return
  }

  if (url.pathname === '/api/set' && req.method === 'POST') {
    let raw = ''
    req.on('data', (c) => (raw += c))
    req.on('end', () => {
      try {
        const body = JSON.parse(raw || '{}')
        const prefix = body.prefix || 'oip'
        const writes = Array.isArray(body.writes) ? body.writes : [{ tag: body.tag, value: body.value }]
        for (const w of writes) {
          if (!w || !w.tag) continue
          const topic = `${prefix}/set/${String(w.tag).split('.').join('/')}`
          const payload = String(w.value)
          publishToBroker(topic, payload, false, 'cockpit')
          pushLog('write', `${topic} := ${payload}`)
        }
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: true, count: writes.length }))
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: e.message }))
      }
    })
    return
  }

  if (url.pathname.startsWith('/media/')) {
    const rel = url.pathname.slice('/media/'.length).replace(/\.\./g, '')
    const fp = join(SHOTS_DIR, rel)
    if (existsSync(fp)) {
      res.writeHead(200, { 'Content-Type': MIME[extname(fp)] || 'application/octet-stream' })
      res.end(readFileSync(fp))
      return
    }
  }

  const filePath = url.pathname === '/' ? join(COCKPIT_DIR, 'index.html') : join(COCKPIT_DIR, url.pathname.replace(/\.\./g, ''))
  if (existsSync(filePath)) {
    res.writeHead(200, { 'Content-Type': MIME[extname(filePath)] || 'application/octet-stream' })
    res.end(readFileSync(filePath))
    return
  }

  res.writeHead(404)
  res.end('Not found')
})

mqttHttpServer.listen(MQTT_WS_PORT, '127.0.0.1', () => {
  console.log(`✓ Medical BCI MQTT-over-WebSocket Broker listening on ws://127.0.0.1:${MQTT_WS_PORT}`)
})

cockpitServer.listen(HTTP_PORT, '127.0.0.1', () => {
  console.log(`✓ Medical BCI & Neuro-Rehab Cockpit running at http://127.0.0.1:${HTTP_PORT}/`)
})
