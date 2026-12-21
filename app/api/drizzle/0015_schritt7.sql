ALTER TABLE "candidate" ADD COLUMN "loeschen_ab" date;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "anonymisiert_am" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "anonymisiert_visum" text;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "loeschfrist_monate" integer;--> statement-breakpoint
GRANT UPDATE (loeschfrist_monate) ON tenant TO crm_app;
