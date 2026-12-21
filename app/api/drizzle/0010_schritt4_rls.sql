-- Schritt 4: Zugriff auf Vakanzen und Bewerbungen nach Mandant und Filiale

ALTER TABLE vacancy ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY mandant_filiale ON vacancy
  USING (tenant_id = app_tenant() AND app_branch_ok(branch_id) AND EXISTS (SELECT 1 FROM customer k WHERE k.id = customer_id))
  WITH CHECK (tenant_id = app_tenant() AND app_branch_ok(branch_id) AND EXISTS (SELECT 1 FROM customer k WHERE k.id = customer_id));--> statement-breakpoint

ALTER TABLE vacancy_beruf ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY ueber_vakanz ON vacancy_beruf
  USING (tenant_id = app_tenant() AND EXISTS (SELECT 1 FROM vacancy v WHERE v.id = vacancy_id))
  WITH CHECK (tenant_id = app_tenant() AND EXISTS (SELECT 1 FROM vacancy v WHERE v.id = vacancy_id));--> statement-breakpoint

-- Bewerbung: nur sichtbar, wenn Vakanz UND Kandidat sichtbar sind
ALTER TABLE application ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY mandant_filiale ON application
  USING (tenant_id = app_tenant() AND app_branch_ok(branch_id)
    AND EXISTS (SELECT 1 FROM vacancy v WHERE v.id = vacancy_id) AND EXISTS (SELECT 1 FROM candidate c WHERE c.id = candidate_id))
  WITH CHECK (tenant_id = app_tenant() AND app_branch_ok(branch_id)
    AND EXISTS (SELECT 1 FROM vacancy v WHERE v.id = vacancy_id) AND EXISTS (SELECT 1 FROM candidate c WHERE c.id = candidate_id));--> statement-breakpoint

ALTER TABLE application_verlauf ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY ueber_bewerbung ON application_verlauf
  USING (tenant_id = app_tenant() AND EXISTS (SELECT 1 FROM application a WHERE a.id = application_id))
  WITH CHECK (tenant_id = app_tenant() AND EXISTS (SELECT 1 FROM application a WHERE a.id = application_id));--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON vacancy, vacancy_beruf, application TO crm_app;--> statement-breakpoint
GRANT SELECT, INSERT ON application_verlauf TO crm_app;--> statement-breakpoint
-- PLZ-Koordinaten: öffentliche Referenzdaten, nur lesen
GRANT SELECT ON plz_koordinate TO crm_app;
