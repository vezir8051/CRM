ALTER TABLE "app_user" ADD COLUMN "erfasst_visum" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "app_user" ADD COLUMN "mutiert_am" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "app_user" ADD COLUMN "mutiert_visum" text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE app_user SET mutiert_am = erstellt_am;--> statement-breakpoint

-- Benutzer verwalten: Die App darf Mitgliedschaften nur im eigenen Mandanten anlegen und ändern,
-- und nur Benutzer ändern, die zum eigenen Mandanten gehören. Lesen bleibt offen (Anmeldung ohne Mandant).
GRANT INSERT, UPDATE ON membership TO crm_app;--> statement-breakpoint
ALTER TABLE membership ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY lesen ON membership FOR SELECT USING (true);--> statement-breakpoint
CREATE POLICY anlegen ON membership FOR INSERT WITH CHECK (tenant_id = app_tenant());--> statement-breakpoint
CREATE POLICY aendern ON membership FOR UPDATE USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant());--> statement-breakpoint
ALTER TABLE app_user ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY lesen ON app_user FOR SELECT USING (true);--> statement-breakpoint
CREATE POLICY anlegen ON app_user FOR INSERT WITH CHECK (app_tenant() IS NOT NULL);--> statement-breakpoint
CREATE POLICY aendern ON app_user FOR UPDATE USING (EXISTS (SELECT 1 FROM membership m WHERE m.user_id = app_user.id AND m.tenant_id = app_tenant()));
