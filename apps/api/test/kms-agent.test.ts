import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, get } from 'node:https'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { kmsAgent } from '../src/kms-agent.js'

test('KMS requires trusted TLS 1.3 and hybrid key exchange', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'cw-kms-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  execFileSync('openssl', ['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256',
    '-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1',
    '-keyout','key','-out','cert'], { cwd: dir, stdio:'ignore' })
  const cert = readFileSync(join(dir,'cert'))
  const key = readFileSync(join(dir,'key'))
  async function handshake(ecdhCurve: string, trusted = true) {
    const agent = kmsAgent()
    const server = createServer({ key, cert, ecdhCurve }, (_,res) => res.end())
    try {
      await new Promise<void>((resolve,reject) => {
        server.once('error',reject)
        server.listen(0,'127.0.0.1',resolve)
      })
      const addr = server.address()
      assert(addr && typeof addr !== 'string')
      return await new Promise<string | undefined>((resolve,reject) => {
        const req = get({ agent, hostname:'127.0.0.1', port:addr.port, ca:trusted ? cert : undefined }, res => {
          res.resume()
          resolve((res.socket as import('node:tls').TLSSocket).getEphemeralKeyInfo()?.name)
        })
        req.on('error',reject)
        req.setTimeout(5000, () => req.destroy(Error('timeout')))
      })
    } finally {
      agent.destroy()
      server.close()
    }
  }
  assert.equal(await handshake('X25519MLKEM768'), 'X25519MLKEM768')
  await assert.rejects(handshake('X25519'), /handshake failure|no suitable key share/i)
  await assert.rejects(handshake('X25519MLKEM768', false), /self.signed|certificate/i)
})
