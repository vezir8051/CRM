CREATE TABLE "faktura" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"nr" integer NOT NULL,
	"customer_id" uuid NOT NULL,
	"datum" date NOT NULL,
	"faellig_am" date NOT NULL,
	"betrag" numeric(12, 2) NOT NULL,
	"status" text DEFAULT 'offen' NOT NULL,
	"is_test" boolean DEFAULT false NOT NULL,
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fakturaposition" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"freigabe_id" uuid NOT NULL,
	"rapport_id" uuid NOT NULL,
	"einsatz_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"datum" date NOT NULL,
	"bezeichnung" text NOT NULL,
	"anzahl" numeric(8, 2) NOT NULL,
	"ansatz" numeric(12, 2),
	"betrag" numeric(12, 2),
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "freigabe" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"nr" integer NOT NULL,
	"name" text NOT NULL,
	"typ" text NOT NULL,
	"anzahl" integer NOT NULL,
	"daten" "bytea" NOT NULL,
	"is_test" boolean DEFAULT false NOT NULL,
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lohnposition" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"freigabe_id" uuid NOT NULL,
	"rapport_id" uuid NOT NULL,
	"einsatz_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"datum" date NOT NULL,
	"lohnart" text NOT NULL,
	"anzahl" numeric(8, 2) NOT NULL,
	"ansatz" numeric(12, 2),
	"betrag" numeric(12, 2),
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mahnung" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"datum" date NOT NULL,
	"stufe" integer NOT NULL,
	"versandart" text NOT NULL,
	"empfaenger" text NOT NULL,
	"fakturen" jsonb NOT NULL,
	"details" text DEFAULT '' NOT NULL,
	"is_test" boolean DEFAULT false NOT NULL,
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rapport" ADD COLUMN "freigabe_id" uuid;--> statement-breakpoint
ALTER TABLE "faktura" ADD CONSTRAINT "faktura_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faktura" ADD CONSTRAINT "faktura_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faktura" ADD CONSTRAINT "faktura_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fakturaposition" ADD CONSTRAINT "fakturaposition_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fakturaposition" ADD CONSTRAINT "fakturaposition_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fakturaposition" ADD CONSTRAINT "fakturaposition_freigabe_id_freigabe_id_fk" FOREIGN KEY ("freigabe_id") REFERENCES "public"."freigabe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fakturaposition" ADD CONSTRAINT "fakturaposition_rapport_id_rapport_id_fk" FOREIGN KEY ("rapport_id") REFERENCES "public"."rapport"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fakturaposition" ADD CONSTRAINT "fakturaposition_einsatz_id_einsatz_id_fk" FOREIGN KEY ("einsatz_id") REFERENCES "public"."einsatz"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fakturaposition" ADD CONSTRAINT "fakturaposition_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "freigabe" ADD CONSTRAINT "freigabe_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "freigabe" ADD CONSTRAINT "freigabe_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lohnposition" ADD CONSTRAINT "lohnposition_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lohnposition" ADD CONSTRAINT "lohnposition_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lohnposition" ADD CONSTRAINT "lohnposition_freigabe_id_freigabe_id_fk" FOREIGN KEY ("freigabe_id") REFERENCES "public"."freigabe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lohnposition" ADD CONSTRAINT "lohnposition_rapport_id_rapport_id_fk" FOREIGN KEY ("rapport_id") REFERENCES "public"."rapport"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lohnposition" ADD CONSTRAINT "lohnposition_einsatz_id_einsatz_id_fk" FOREIGN KEY ("einsatz_id") REFERENCES "public"."einsatz"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lohnposition" ADD CONSTRAINT "lohnposition_candidate_id_candidate_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidate"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mahnung" ADD CONSTRAINT "mahnung_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mahnung" ADD CONSTRAINT "mahnung_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mahnung" ADD CONSTRAINT "mahnung_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "faktura_nr_uq" ON "faktura" USING btree ("tenant_id","nr");--> statement-breakpoint
CREATE INDEX "faktura_customer_idx" ON "faktura" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fakturaposition_rapport_uq" ON "fakturaposition" USING btree ("rapport_id");--> statement-breakpoint
CREATE INDEX "fakturaposition_customer_idx" ON "fakturaposition" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "freigabe_nr_uq" ON "freigabe" USING btree ("tenant_id","nr");--> statement-breakpoint
CREATE UNIQUE INDEX "lohnposition_rapport_uq" ON "lohnposition" USING btree ("rapport_id");--> statement-breakpoint
CREATE INDEX "lohnposition_candidate_idx" ON "lohnposition" USING btree ("candidate_id");--> statement-breakpoint
CREATE INDEX "mahnung_customer_idx" ON "mahnung" USING btree ("customer_id","datum");--> statement-breakpoint
ALTER TABLE "rapport" ADD CONSTRAINT "rapport_freigabe_id_freigabe_id_fk" FOREIGN KEY ("freigabe_id") REFERENCES "public"."freigabe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rapport_freigabe_idx" ON "rapport" USING btree ("freigabe_id");