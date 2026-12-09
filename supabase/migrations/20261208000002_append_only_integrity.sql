-- Enforce append-only records and consistent updated_at timestamps.
BEGIN;

CREATE FUNCTION set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER app_users_set_updated_at
  BEFORE UPDATE ON app_users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER activities_set_updated_at
  BEFORE UPDATE ON activities
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER events_set_updated_at
  BEFORE UPDATE ON events
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE FUNCTION reject_immutable_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only; create an amendment instead', TG_TABLE_NAME
    USING ERRCODE = '55000';
END;
$$;

CREATE TRIGGER activity_audit_log_immutable
  BEFORE UPDATE OR DELETE ON activity_audit_log
  FOR EACH ROW EXECUTE FUNCTION reject_immutable_mutation();

CREATE TRIGGER monthly_attestations_immutable
  BEFORE UPDATE OR DELETE ON monthly_attestations
  FOR EACH ROW EXECUTE FUNCTION reject_immutable_mutation();

CREATE TRIGGER activity_verifications_immutable
  BEFORE UPDATE OR DELETE ON activity_verifications
  FOR EACH ROW EXECUTE FUNCTION reject_immutable_mutation();

COMMIT;
