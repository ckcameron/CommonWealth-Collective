import { readFileSync } from 'node:fs'
import pg from 'pg'
import { Signer } from '@aws-sdk/rds-signer'

const { Pool } = pg

const host = required('DATABASE_HOST')
const port = Number(process.env.DATABASE_PORT ?? '5432')
const database = process.env.DATABASE_NAME ?? 'commonwealth'
const user = process.env.DATABASE_USER ?? 'cw_api'
const region = required('DATABASE_REGION')
const useIam = (process.env.DATABASE_AUTH_MODE ?? 'iam') === 'iam'
const caPath = process.env.DATABASE_SSL_CA

if (!caPath) throw new Error('DATABASE_SSL_CA must point to the trusted Amazon RDS CA bundle')

const signer = useIam ? new Signer({ hostname: host, port, username: user, region }) : undefined

export const pool = new Pool({
  host,
  port,
  database,
  user,
  max: Number(process.env.DATABASE_POOL_MAX ?? '12'),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  ssl: { ca: readFileSync(caPath, 'utf8'), rejectUnauthorized: true },
  password: useIam
    ? async () => signer!.getAuthToken()
    : required('DATABASE_PASSWORD'),
})

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}
