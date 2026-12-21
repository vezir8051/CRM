ALTER TABLE "vorlage" ADD COLUMN "datei" "bytea";--> statement-breakpoint
ALTER TABLE "vorlage" ADD COLUMN "dateiname" text DEFAULT '' NOT NULL;