ALTER TABLE "login_attempt" ADD COLUMN "quelle" text;--> statement-breakpoint
CREATE INDEX "login_attempt_quelle_idx" ON "login_attempt" USING btree ("am") WHERE quelle IS NOT NULL;--> statement-breakpoint
-- Sperre nach Fehlversuchen: Die App bucht jeden Versuch vor der Passwortprüfung und stellt ihn bei Erfolg um.
-- Dafür darf sie «ok» und «quelle» ändern und eine Buchung wieder löschen. Konto und Zeit bleiben unveränderbar.
GRANT UPDATE (ok, quelle), DELETE ON login_attempt TO crm_app;
