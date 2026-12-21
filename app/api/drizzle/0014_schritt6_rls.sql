-- Schritt 6: Datenfreigabe und Lohnpositionen nur mit Lohnrecht; Faktura und Mahnwesen nach Filiale und sichtbarem Kunden.

ALTER TABLE freigabe ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY lohn_filiale ON freigabe
  USING (tenant_id = app_tenant() AND app_lohn() AND app_branch_ok(branch_id))
  WITH CHECK (tenant_id = app_tenant() AND app_lohn() AND app_branch_ok(branch_id));--> statement-breakpoint

ALTER TABLE lohnposition ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY lohn_filiale ON lohnposition
  USING (tenant_id = app_tenant() AND app_lohn() AND app_branch_ok(branch_id) AND EXISTS (SELECT 1 FROM candidate c WHERE c.id = candidate_id))
  WITH CHECK (tenant_id = app_tenant() AND app_lohn() AND app_branch_ok(branch_id) AND EXISTS (SELECT 1 FROM candidate c WHERE c.id = candidate_id));--> statement-breakpoint

ALTER TABLE fakturaposition ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY mandant_filiale ON fakturaposition
  USING (tenant_id = app_tenant() AND app_branch_ok(branch_id) AND EXISTS (SELECT 1 FROM customer k WHERE k.id = customer_id))
  WITH CHECK (tenant_id = app_tenant() AND app_branch_ok(branch_id) AND EXISTS (SELECT 1 FROM customer k WHERE k.id = customer_id));--> statement-breakpoint

ALTER TABLE faktura ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY mandant_filiale ON faktura
  USING (tenant_id = app_tenant() AND app_branch_ok(branch_id) AND EXISTS (SELECT 1 FROM customer k WHERE k.id = customer_id))
  WITH CHECK (tenant_id = app_tenant() AND app_branch_ok(branch_id) AND EXISTS (SELECT 1 FROM customer k WHERE k.id = customer_id));--> statement-breakpoint

ALTER TABLE mahnung ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY mandant_filiale ON mahnung
  USING (tenant_id = app_tenant() AND app_branch_ok(branch_id) AND EXISTS (SELECT 1 FROM customer k WHERE k.id = customer_id))
  WITH CHECK (tenant_id = app_tenant() AND app_branch_ok(branch_id) AND EXISTS (SELECT 1 FROM customer k WHERE k.id = customer_id));--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON freigabe, lohnposition, fakturaposition, faktura, mahnung TO crm_app;
