import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readDatabaseTopology } from '../src/db-config.js'

const regional = {
  DATABASE_TOPOLOGY: 'regional-test', DEPLOYMENT_ENVIRONMENT: 'test',
  DATABASE_REGION: 'us-west-2', DATABASE_HOST: 'test.cluster-example.us-west-2.rds.amazonaws.com',
}
test('global is the default, with a required global cluster identifier', () => {
  assert.throws(() => readDatabaseTopology({ DATABASE_HOST: 'global.example' }), /GLOBAL_CLUSTER/)
  assert.deepEqual(readDatabaseTopology({
    DATABASE_HOST: 'global.example', AURORA_GLOBAL_CLUSTER_ID: 'example',
  }), { kind: 'global', clusterId: 'example' })
})
test('isolated test may use a regional IAM signer', () => {
  assert.deepEqual(readDatabaseTopology(regional), { kind: 'regional-test', region: 'us-west-2' })
})
test('regional selection fails closed if the topology or endpoint is ambiguous', () => {
  for (const overrides of [
    { DEPLOYMENT_ENVIRONMENT: 'production' }, { DEPLOYMENT_ENVIRONMENT: undefined },
    { AURORA_GLOBAL_CLUSTER_ID: 'production' }, { DATABASE_REGION: 'us-east-1' },
    { DATABASE_HOST: 'test.cluster-ro-example.us-west-2.rds.amazonaws.com' },
    { DATABASE_HOST: 'test.cluster-example.us-west-2.rds.amazonaws.com.evil.test' },
    { DATABASE_TOPOLOGY: 'automatic' },
  ]) assert.throws(() => readDatabaseTopology({ ...regional, ...overrides }))
})
