-- Teil 2b: neue Tabellen unter RLS. Lohn- und Bankdaten zusätzlich nur mit app.lohn = '1' (Recht lohn.lesen).

CREATE OR REPLACE FUNCTION app_lohn() RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT coalesce(current_setting('app.lohn', true), '') = '1' $$;--> statement-breakpoint

ALTER TABLE candidate_teil ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY ueber_kandidat ON candidate_teil
  USING (tenant_id = app_tenant() AND EXISTS (SELECT 1 FROM candidate c WHERE c.id = candidate_id)
         AND (teil NOT IN ('lohnparameter', 'quellensteuer') OR app_lohn()))
  WITH CHECK (tenant_id = app_tenant() AND EXISTS (SELECT 1 FROM candidate c WHERE c.id = candidate_id)
         AND (teil NOT IN ('lohnparameter', 'quellensteuer') OR app_lohn()));--> statement-breakpoint

ALTER TABLE lohndaten ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY ueber_kandidat_lohn ON lohndaten
  USING (tenant_id = app_tenant() AND app_lohn() AND EXISTS (SELECT 1 FROM candidate c WHERE c.id = candidate_id))
  WITH CHECK (tenant_id = app_tenant() AND app_lohn() AND EXISTS (SELECT 1 FROM candidate c WHERE c.id = candidate_id));--> statement-breakpoint

ALTER TABLE customer_teil ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY ueber_kunde ON customer_teil
  USING (tenant_id = app_tenant() AND EXISTS (SELECT 1 FROM customer c WHERE c.id = customer_id))
  WITH CHECK (tenant_id = app_tenant() AND EXISTS (SELECT 1 FROM customer c WHERE c.id = customer_id));--> statement-breakpoint

ALTER TABLE kostenstelle ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY ueber_kunde ON kostenstelle
  USING (tenant_id = app_tenant() AND EXISTS (SELECT 1 FROM customer c WHERE c.id = customer_id))
  WITH CHECK (tenant_id = app_tenant() AND EXISTS (SELECT 1 FROM customer c WHERE c.id = customer_id));--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON candidate_teil, customer_teil, kostenstelle, lohndaten TO crm_app;
