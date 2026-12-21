ALTER TABLE "activity" ADD COLUMN "nr" integer;--> statement-breakpoint
UPDATE "activity" a SET "nr" = x.n FROM (SELECT id, row_number() OVER (PARTITION BY tenant_id ORDER BY erfasst_am, id) AS n FROM "activity") x WHERE a.id = x.id;--> statement-breakpoint
INSERT INTO "counter" (tenant_id, art, wert) SELECT tenant_id, 'aktivitaet', max(nr) FROM "activity" GROUP BY tenant_id ON CONFLICT (tenant_id, art) DO UPDATE SET wert = GREATEST("counter".wert, EXCLUDED.wert);--> statement-breakpoint
ALTER TABLE "activity" ALTER COLUMN "nr" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "activity_nr_uq" ON "activity" USING btree ("tenant_id","nr");
