-- Schritt 2: neue Tabellen unter RLS, Rechte für die App-Rolle

-- Foto und Berufe: sichtbar, wenn der Kandidat sichtbar ist
ALTER TABLE candidate_foto ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY ueber_kandidat ON candidate_foto
  USING (tenant_id = app_tenant() AND EXISTS (SELECT 1 FROM candidate c WHERE c.id = candidate_id))
  WITH CHECK (tenant_id = app_tenant() AND EXISTS (SELECT 1 FROM candidate c WHERE c.id = candidate_id));--> statement-breakpoint

ALTER TABLE candidate_beruf ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY ueber_kandidat ON candidate_beruf
  USING (tenant_id = app_tenant() AND EXISTS (SELECT 1 FROM candidate c WHERE c.id = candidate_id))
  WITH CHECK (tenant_id = app_tenant() AND EXISTS (SELECT 1 FROM candidate c WHERE c.id = candidate_id));--> statement-breakpoint

-- Protokoll: nur anfügen; Lesen nur im eigenen Mandanten (Auswertung in Schritt 7)
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY mandant ON audit_log USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant() AND user_id = app_user());--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON candidate_foto, candidate_beruf TO crm_app;--> statement-breakpoint
GRANT SELECT, INSERT ON audit_log TO crm_app;--> statement-breakpoint
GRANT USAGE ON SEQUENCE audit_log_id_seq TO crm_app;
