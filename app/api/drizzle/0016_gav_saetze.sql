ALTER TABLE "einsatz" ADD COLUMN "lohnklasse" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "regelwert" ADD COLUMN "stufe" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "regelwert" ADD COLUMN "alter_von" integer;--> statement-breakpoint
ALTER TABLE "regelwert" ADD COLUMN "alter_bis" integer;