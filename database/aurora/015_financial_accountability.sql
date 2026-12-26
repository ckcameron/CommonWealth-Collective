BEGIN;
-- Deliberately not a bank account or payment processor ledger. Only publication-safe
-- copies of actual settled cash movements; no contact, bank or payment identifiers.
CREATE TABLE public.financial_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 transaction_date date NOT NULL CHECK(transaction_date >= DATE '2000-01-01'),
 kind text NOT NULL CHECK(kind IN ('funding','expense')),
 amount_cents bigint NOT NULL CHECK(amount_cents BETWEEN 1 AND 999999999999),
 category text NOT NULL CHECK((kind='funding' AND category IN ('donations','grants','dues','founder contributions','other funding')) OR
 (kind='expense' AND category IN ('formation and regulatory','hosting and domains','infrastructure','registered agent','bookkeeping','phone and email','data archiving','promotional materials','community programs','other expenses'))),
 source_label text NOT NULL CHECK(char_length(trim(source_label)) BETWEEN 1 AND 160),
 description text NOT NULL CHECK(char_length(trim(description)) BETWEEN 1 AND 2000),
 is_test boolean NOT NULL,
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','published','retracted')),
 created_by uuid NOT NULL REFERENCES public.app_users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 published_at timestamptz,
 published_by uuid REFERENCES public.app_users(id),
 retracted_at timestamptz,
 CHECK((state='draft' AND published_at IS NULL AND published_by IS NULL AND retracted_at IS NULL) OR
 (state='published' AND published_at IS NOT NULL AND published_by IS NOT NULL AND retracted_at IS NULL) OR
 (state='retracted' AND published_at IS NOT NULL AND published_by IS NOT NULL AND retracted_at IS NOT NULL))
);
CREATE INDEX financial_public_month ON public.financial_entries(is_test,transaction_date DESC,id DESC) WHERE state='published';
ALTER TABLE public.financial_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY finance_public_read ON public.financial_entries FOR SELECT USING(state='published');
CREATE POLICY finance_governance_read ON public.financial_entries FOR SELECT USING(app.has_role('manager') OR app.has_role('admin') OR app.has_role('director'));
CREATE POLICY finance_manager_insert ON public.financial_entries FOR INSERT WITH CHECK((app.has_role('manager') OR app.has_role('admin')) AND created_by=app.current_user_id() AND state='draft');
CREATE POLICY finance_manager_update ON public.financial_entries FOR UPDATE USING(app.has_role('manager') OR app.has_role('admin')) WITH CHECK(app.has_role('manager') OR app.has_role('admin'));
REVOKE ALL ON public.financial_entries FROM cw_api;
GRANT SELECT, INSERT, UPDATE ON public.financial_entries TO cw_api;
CREATE FUNCTION app.enforce_financial_change() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.id<>OLD.id OR NEW.is_test<>OLD.is_test OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at THEN
  RAISE EXCEPTION 'Immutable financial record identity';
 END IF;
 IF OLD.state='published' AND (NEW.state<>'retracted' OR
  ROW(NEW.transaction_date,NEW.kind,NEW.amount_cents,NEW.category,NEW.source_label,NEW.description,NEW.published_at,NEW.published_by)
  IS DISTINCT FROM ROW(OLD.transaction_date,OLD.kind,OLD.amount_cents,OLD.category,OLD.source_label,OLD.description,OLD.published_at,OLD.published_by)) THEN
  RAISE EXCEPTION 'Retract a published record before editing';
 END IF;
 IF OLD.state='retracted' AND NEW.state<>'draft' THEN RAISE EXCEPTION 'Review revised draft before publishing'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER financial_transition BEFORE UPDATE ON public.financial_entries FOR EACH ROW EXECUTE FUNCTION app.enforce_financial_change();
CREATE FUNCTION app.audit_financial_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.admin_audit_log(actor_id,action,target_table,target_id,before_state,after_state)
 VALUES(app.current_user_id(),lower(TG_OP),TG_TABLE_NAME,NEW.id::text,
 CASE WHEN TG_OP='UPDATE' THEN jsonb_build_object('state',OLD.state,'amount_cents',OLD.amount_cents,'transaction_date',OLD.transaction_date,'kind',OLD.kind,'category',OLD.category) ELSE NULL END,
 jsonb_build_object('state',NEW.state,'amount_cents',NEW.amount_cents,'transaction_date',NEW.transaction_date,'kind',NEW.kind,'category',NEW.category,'is_test',NEW.is_test));
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app.audit_financial_change() FROM PUBLIC;
CREATE TRIGGER audit_financial_entry AFTER INSERT OR UPDATE ON public.financial_entries FOR EACH ROW EXECUTE FUNCTION app.audit_financial_change();
COMMIT;
