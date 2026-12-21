-- Schritt 5: Verleih, Festvermittlung, Regelwerk, Dokumente unter RLS (Mandant, Filiale, sichtbare Bezüge). Vorschuss nur mit Lohnrecht.

ALTER TABLE regelwert ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY mandant ON regelwert USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant());--> statement-breakpoint

ALTER TABLE vorlage ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY mandant ON vorlage USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant());--> statement-breakpoint

ALTER TABLE einsatz ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY mandant_filiale ON einsatz
  USING (tenant_id = app_tenant() AND app_branch_ok(branch_id)
    AND EXISTS (SELECT 1 FROM candidate c WHERE c.id = candidate_id) AND EXISTS (SELECT 1 FROM customer k WHERE k.id = customer_id))
  WITH CHECK (tenant_id = app_tenant() AND app_branch_ok(branch_id)
    AND EXISTS (SELECT 1 FROM candidate c WHERE c.id = candidate_id) AND EXISTS (SELECT 1 FROM customer k WHERE k.id = customer_id));--> statement-breakpoint

ALTER TABLE rapport ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY ueber_einsatz ON rapport
  USING (tenant_id = app_tenant() AND EXISTS (SELECT 1 FROM einsatz e WHERE e.id = einsatz_id))
  WITH CHECK (tenant_id = app_tenant() AND EXISTS (SELECT 1 FROM einsatz e WHERE e.id = einsatz_id));--> statement-breakpoint

ALTER TABLE vorschuss ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY lohn_filiale ON vorschuss
  USING (tenant_id = app_tenant() AND app_lohn() AND app_branch_ok(branch_id) AND EXISTS (SELECT 1 FROM candidate c WHERE c.id = candidate_id))
  WITH CHECK (tenant_id = app_tenant() AND app_lohn() AND app_branch_ok(branch_id) AND EXISTS (SELECT 1 FROM candidate c WHERE c.id = candidate_id));--> statement-breakpoint

ALTER TABLE festvermittlung ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY mandant_filiale ON festvermittlung
  USING (tenant_id = app_tenant() AND app_branch_ok(branch_id)
    AND EXISTS (SELECT 1 FROM candidate c WHERE c.id = candidate_id) AND EXISTS (SELECT 1 FROM customer k WHERE k.id = customer_id))
  WITH CHECK (tenant_id = app_tenant() AND app_branch_ok(branch_id)
    AND EXISTS (SELECT 1 FROM candidate c WHERE c.id = candidate_id) AND EXISTS (SELECT 1 FROM customer k WHERE k.id = customer_id));--> statement-breakpoint

-- Dokument: Filiale und jeder gesetzte Bezug muss sichtbar sein
ALTER TABLE dokument ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY mandant_filiale ON dokument
  USING (tenant_id = app_tenant() AND app_branch_ok(branch_id)
    AND (candidate_id IS NULL OR EXISTS (SELECT 1 FROM candidate c WHERE c.id = candidate_id))
    AND (customer_id IS NULL OR EXISTS (SELECT 1 FROM customer k WHERE k.id = customer_id)))
  WITH CHECK (tenant_id = app_tenant() AND app_branch_ok(branch_id)
    AND (candidate_id IS NULL OR EXISTS (SELECT 1 FROM candidate c WHERE c.id = candidate_id))
    AND (customer_id IS NULL OR EXISTS (SELECT 1 FROM customer k WHERE k.id = customer_id)));--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON regelwert, vorlage, einsatz, rapport, vorschuss, festvermittlung, dokument TO crm_app;
