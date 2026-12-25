import { Agent } from 'node:https'

// Scope the policy to KMS. Aurora and identity-provider connections negotiate independently.
export function kmsAgent() {
  return new Agent({
    keepAlive: true,
    maxSockets: 50,
    maxCachedSessions: 0,
    minVersion: 'TLSv1.3',
    ecdhCurve: 'X25519MLKEM768',
    rejectUnauthorized: true
  })
}
