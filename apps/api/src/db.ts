import {databaseTLS} from './transport.js'
import { readFileSync } from 'node:fs'
import pg from 'pg'
import { Signer } from '@aws-sdk/rds-signer'
import { RDSClient, DescribeGlobalClustersCommand } from '@aws-sdk/client-rds'
import { readDatabaseTopology } from './db-config.js'

const { Pool } = pg
const host = required('DATABASE_HOST')
const port = Number(process.env.DATABASE_PORT ?? '5432')
const database = process.env.DATABASE_NAME ?? 'commonwealth'
const user = process.env.DATABASE_USER ?? 'cw_api'
const topology = readDatabaseTopology(process.env)
const controlRegions = (process.env.RDS_CONTROL_REGIONS ?? 'us-west-2,us-east-1,us-east-2')
  .split(',').map(value => value.trim()).filter(Boolean)
const useIam = (process.env.DATABASE_AUTH_MODE ?? 'iam') === 'iam'
const caPath = process.env.DATABASE_SSL_CA
if (!caPath) throw new Error('DATABASE_SSL_CA must point to the trusted Amazon RDS CA bundle')

const rdsClients = (topology.kind === 'global' ? controlRegions : []).map(region => ({ region, client: new RDSClient({ region }) }))
let cachedWriterRegion: { region: string; expiresAt: number } | undefined

async function discoverWriterRegion(): Promise<string> {
  if (topology.kind === 'regional-test') return topology.region
  const globalClusterId = topology.clusterId
  if (cachedWriterRegion && cachedWriterRegion.expiresAt > Date.now()) return cachedWriterRegion.region
  let lastError: unknown
  for (const entry of rdsClients) {
    try {
      const result = await entry.client.send(new DescribeGlobalClustersCommand({
        GlobalClusterIdentifier: globalClusterId,
      }))
      const global = result.GlobalClusters?.find(item => item.GlobalClusterIdentifier === globalClusterId)
      const writerArn = global?.GlobalClusterMembers?.find(member => member.IsWriter)?.DBClusterArn
      const writerRegion = writerArn?.split(':')[3]
      if (!writerRegion) throw new Error('Aurora Global Database did not report a primary writer cluster')
      cachedWriterRegion = { region: writerRegion, expiresAt: Date.now() + 15_000 }
      return writerRegion
    } catch (error) {
      lastError = error
    }
  }
  throw new Error(`Unable to discover Aurora Global Database writer region: ${String(lastError)}`)
}

const pool = new Pool({
  host,
  port,
  database,
  user,
  max: Number(process.env.DATABASE_POOL_MAX ?? '12'),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  ssl: databaseTLS(readFileSync(caPath,'utf8'),process.env.DATABASE_REQUIRE_HYBRID==='true'),
  password: useIam
    ? async () => {
        const region = await discoverWriterRegion()
        return new Signer({ hostname: host, port, username: user, region }).getAuthToken()
      }
    : required('DATABASE_PASSWORD'),
})

export { pool, discoverWriterRegion }

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

// Emit negotiated properties only. Do not record session IDs or client identifiers.
pool.on('connect',client=>{
  const tls=(client as unknown as {connection:{stream:import('node:tls').TLSSocket}}).connection.stream
  console.info(JSON.stringify({event:'database_tls',protocol:tls.getProtocol(),cipher:tls.getCipher()?.standardName,
    group:(tls.getEphemeralKeyInfo() as {name?:string}|null)?.name??'unknown'}))
})

// pg emits errors on the pool for disconnected idle clients, independently of
// pending query promises. EventEmitter's unhandled "error" would terminate the
// process during a transient network outage or failover. The pool removes its
// failed client; report a sanitized event and let readiness reflect recovery.
pool.on('error', () => {
  console.error(JSON.stringify({event:'database_idle_client_error'}))
})
