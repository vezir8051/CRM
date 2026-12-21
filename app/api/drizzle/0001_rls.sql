-- Zugriffsregeln: Die App verbindet sich als crm_app (ohne BYPASSRLS).
-- Pro Transaktion setzt die API: app.tenant_id, app.user_id, app.branch_ids ('*' = alle Filialen).

CREATE FUNCTION app_tenant() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;--> statement-breakpoint
CREATE FUNCTION app_user() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;--> statement-breakpoint
CREATE FUNCTION app_branch_ok(b uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('app.branch_ids', true), '') = '*'
      OR b = ANY (string_to_array(nullif(current_setting('app.branch_ids', true), ''), ',')::uuid[])
$$;--> statement-breakpoint

ALTER TABLE branch ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY mandant ON branch USING (tenant_id = app_tenant());--> statement-breakpoint

ALTER TABLE counter ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY mandant ON counter USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant());--> statement-breakpoint

ALTER TABLE user_pref ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY eigene ON user_pref USING (tenant_id = app_tenant() AND user_id = app_user()) WITH CHECK (tenant_id = app_tenant() AND user_id = app_user());--> statement-breakpoint

ALTER TABLE saved_search ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY eigene ON saved_search USING (tenant_id = app_tenant() AND user_id = app_user()) WITH CHECK (tenant_id = app_tenant() AND user_id = app_user());--> statement-breakpoint

ALTER TABLE candidate ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY mandant_filiale ON candidate USING (tenant_id = app_tenant() AND app_branch_ok(branch_id)) WITH CHECK (tenant_id = app_tenant() AND app_branch_ok(branch_id));--> statement-breakpoint

ALTER TABLE customer ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY mandant_filiale ON customer USING (tenant_id = app_tenant() AND app_branch_ok(branch_id)) WITH CHECK (tenant_id = app_tenant() AND app_branch_ok(branch_id));--> statement-breakpoint

ALTER TABLE activity ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY mandant_filiale ON activity USING (tenant_id = app_tenant() AND app_branch_ok(branch_id)) WITH CHECK (tenant_id = app_tenant() AND app_branch_ok(branch_id));--> statement-breakpoint

-- Kontakte: sichtbar, wenn der Kunde sichtbar ist (RLS von customer greift in der Unterabfrage)
ALTER TABLE contact ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY ueber_kunde ON contact
  USING (tenant_id = app_tenant() AND EXISTS (SELECT 1 FROM customer c WHERE c.id = customer_id))
  WITH CHECK (tenant_id = app_tenant() AND EXISTS (SELECT 1 FROM customer c WHERE c.id = customer_id));--> statement-breakpoint

-- Rechte für die App-Rolle
GRANT SELECT ON tenant TO crm_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON app_user TO crm_app;--> statement-breakpoint
GRANT SELECT ON membership TO crm_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON session TO crm_app;--> statement-breakpoint
GRANT SELECT, INSERT ON login_attempt TO crm_app;--> statement-breakpoint
GRANT USAGE ON SEQUENCE login_attempt_id_seq TO crm_app;--> statement-breakpoint
GRANT SELECT ON branch TO crm_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON counter, user_pref TO crm_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON candidate, customer, contact, activity, saved_search TO crm_app;
