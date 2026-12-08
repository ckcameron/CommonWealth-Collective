-- Run as the RDS cluster bootstrap/master principal, not as the application.
-- IAM database authentication is used by the ECS task role; no static password
-- is assigned to cw_api. Keep this role separate from the schema owner.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cw_api') THEN
    CREATE ROLE cw_api LOGIN;
  END IF;
END
$$;
GRANT rds_iam TO cw_api;
