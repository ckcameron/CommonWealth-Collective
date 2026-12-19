/** The regional test topology must be deliberately selected; production always
 * discovers its writer through Aurora Global Database. */
export function readDatabaseTopology(env: NodeJS.ProcessEnv) {
  const topology = env.DATABASE_TOPOLOGY ?? 'global'
  const host = env.DATABASE_HOST
  if (!host) throw new Error('DATABASE_HOST is required')
  if (topology === 'regional-test') {
    if (env.DEPLOYMENT_ENVIRONMENT !== 'test' || env.AURORA_GLOBAL_CLUSTER_ID)
      throw new Error('Regional database topology is restricted to isolated test deployments')
    const region = env.DATABASE_REGION
    if (!region || !/^(us|eu|ap|sa|ca|me|af|il|mx)-[a-z]+-\d+$/.test(region) ||
        !host.endsWith('.' + region + '.rds.amazonaws.com') ||
        !/^[a-z0-9][a-z0-9.-]+$/.test(host) || !host.includes('.cluster-') ||
        host.includes('.cluster-ro-'))
      throw new Error('Regional test requires a canonical Aurora writer endpoint and matching region')
    return { kind: 'regional-test' as const, region }
  }
  if (topology !== 'global') throw new Error('Unknown database topology')
  if (!env.AURORA_GLOBAL_CLUSTER_ID) throw new Error('AURORA_GLOBAL_CLUSTER_ID is required')
  return { kind: 'global' as const, clusterId: env.AURORA_GLOBAL_CLUSTER_ID }
}
