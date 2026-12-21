CREATE TABLE "dokument" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"candidate_id" uuid,
	"customer_id" uuid,
	"contact_id" uuid,
	"einsatz_id" uuid,
	"festvermittlung_id" uuid,
	"vorlage_id" uuid,
	"typ" text NOT NULL,
	"name" text NOT NULL,
	"mime" text NOT NULL,
	"groesse" integer NOT NULL,
	"daten" "bytea" NOT NULL,
	"is_test" boolean DEFAULT false NOT NULL,
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "einsatz" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"nr" integer NOT NULL,
	"customer_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"ab" date NOT NULL,
	"ab_zeit" text DEFAULT '' NOT NULL,
	"ende_voraussichtlich" date,
	"kuendigung_am" date,
	"austrittsgrund" text DEFAULT '' NOT NULL,
	"einsatz_als" text NOT NULL,
	"uvg" text DEFAULT '' NOT NULL,
	"ktg" text DEFAULT '' NOT NULL,
	"einsatzdauer" text DEFAULT '' NOT NULL,
	"contact_id" uuid,
	"melden_bei" text DEFAULT '' NOT NULL,
	"kostenstelle_id" uuid,
	"plz" text DEFAULT '' NOT NULL,
	"arbeitsort" text DEFAULT '' NOT NULL,
	"kanton" text DEFAULT '' NOT NULL,
	"arbeitszeit" text DEFAULT '' NOT NULL,
	"beschaeftigungsgrad" integer,
	"gav" text DEFAULT '' NOT NULL,
	"kalkulation" jsonb NOT NULL,
	"spesen" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"berater_id" uuid,
	"berater_anteil" numeric(5, 2),
	"signatur" text DEFAULT 'offen' NOT NULL,
	"is_test" boolean DEFAULT false NOT NULL,
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "festvermittlung" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"nr" integer NOT NULL,
	"datum" date NOT NULL,
	"art" text NOT NULL,
	"customer_id" uuid NOT NULL,
	"firma" text DEFAULT '' NOT NULL,
	"adresse" text DEFAULT '' NOT NULL,
	"fakturaadresse" text DEFAULT '' NOT NULL,
	"candidate_id" uuid NOT NULL,
	"contact_id" uuid,
	"stellenantritt" date,
	"stellenantritt_als" text NOT NULL,
	"verrechnung_per" date,
	"honorar" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"zusatzkosten" numeric(12, 2),
	"garantie" text DEFAULT '' NOT NULL,
	"berater_id" uuid,
	"berater_anteil" numeric(5, 2),
	"retour" boolean DEFAULT false NOT NULL,
	"is_test" boolean DEFAULT false NOT NULL,
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rapport" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"einsatz_id" uuid NOT NULL,
	"datum" date NOT NULL,
	"kommission" text DEFAULT '' NOT NULL,
	"stunden_ma" numeric(6, 2) NOT NULL,
	"stunden_ku" numeric(6, 2) NOT NULL,
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "regelwert" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"schluessel" text NOT NULL,
	"gav" text DEFAULT '' NOT NULL,
	"wert" numeric(12, 4),
	"quelle" text DEFAULT '' NOT NULL,
	"gueltig_ab" date NOT NULL,
	"gueltig_bis" date,
	"bemerkung" text DEFAULT '' NOT NULL,
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vorlage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"typ" text NOT NULL,
	"fuer" text NOT NULL,
	"sprache" text NOT NULL,
	"inhalt" text DEFAULT '' NOT NULL,
	"is_test" boolean DEFAULT false NOT NULL,
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vorschuss" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"nr" integer NOT NULL,
	"candidate_id" uuid NOT NULL,
	"einsatz_id" uuid,
	"datum" date NOT NULL,
	"guthaben" numeric(12, 2),
	"auszahlung" numeric(12, 2) NOT NULL,
	"art" text NOT NULL,
	"spesen" numeric(12, 2),
	"bank" boolean DEFAULT false NOT NULL,
	"bemerkung" text DEFAULT '' NOT NULL,
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dokument" ADD CONSTRAINT "dokument_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dokument" ADD CONSTRAINT "dokument_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dokument" ADD CONSTRAINT "dokument_candidate_id_candidate_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidate"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dokument" ADD CONSTRAINT "dokument_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dokument" ADD CONSTRAINT "dokument_contact_id_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contact"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dokument" ADD CONSTRAINT "dokument_einsatz_id_einsatz_id_fk" FOREIGN KEY ("einsatz_id") REFERENCES "public"."einsatz"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dokument" ADD CONSTRAINT "dokument_festvermittlung_id_festvermittlung_id_fk" FOREIGN KEY ("festvermittlung_id") REFERENCES "public"."festvermittlung"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dokument" ADD CONSTRAINT "dokument_vorlage_id_vorlage_id_fk" FOREIGN KEY ("vorlage_id") REFERENCES "public"."vorlage"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "einsatz" ADD CONSTRAINT "einsatz_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "einsatz" ADD CONSTRAINT "einsatz_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "einsatz" ADD CONSTRAINT "einsatz_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "einsatz" ADD CONSTRAINT "einsatz_candidate_id_candidate_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidate"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "einsatz" ADD CONSTRAINT "einsatz_contact_id_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contact"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "einsatz" ADD CONSTRAINT "einsatz_kostenstelle_id_kostenstelle_id_fk" FOREIGN KEY ("kostenstelle_id") REFERENCES "public"."kostenstelle"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "einsatz" ADD CONSTRAINT "einsatz_berater_id_app_user_id_fk" FOREIGN KEY ("berater_id") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "festvermittlung" ADD CONSTRAINT "festvermittlung_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "festvermittlung" ADD CONSTRAINT "festvermittlung_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "festvermittlung" ADD CONSTRAINT "festvermittlung_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "festvermittlung" ADD CONSTRAINT "festvermittlung_candidate_id_candidate_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidate"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "festvermittlung" ADD CONSTRAINT "festvermittlung_contact_id_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contact"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "festvermittlung" ADD CONSTRAINT "festvermittlung_berater_id_app_user_id_fk" FOREIGN KEY ("berater_id") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rapport" ADD CONSTRAINT "rapport_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rapport" ADD CONSTRAINT "rapport_einsatz_id_einsatz_id_fk" FOREIGN KEY ("einsatz_id") REFERENCES "public"."einsatz"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "regelwert" ADD CONSTRAINT "regelwert_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vorlage" ADD CONSTRAINT "vorlage_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vorschuss" ADD CONSTRAINT "vorschuss_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vorschuss" ADD CONSTRAINT "vorschuss_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vorschuss" ADD CONSTRAINT "vorschuss_candidate_id_candidate_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidate"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vorschuss" ADD CONSTRAINT "vorschuss_einsatz_id_einsatz_id_fk" FOREIGN KEY ("einsatz_id") REFERENCES "public"."einsatz"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dokument_candidate_idx" ON "dokument" USING btree ("candidate_id");--> statement-breakpoint
CREATE INDEX "dokument_customer_idx" ON "dokument" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "dokument_einsatz_idx" ON "dokument" USING btree ("einsatz_id");--> statement-breakpoint
CREATE UNIQUE INDEX "einsatz_nr_uq" ON "einsatz" USING btree ("tenant_id","nr");--> statement-breakpoint
CREATE INDEX "einsatz_candidate_idx" ON "einsatz" USING btree ("candidate_id");--> statement-breakpoint
CREATE INDEX "einsatz_customer_idx" ON "einsatz" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "festvermittlung_nr_uq" ON "festvermittlung" USING btree ("tenant_id","nr");--> statement-breakpoint
CREATE INDEX "festvermittlung_customer_idx" ON "festvermittlung" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "festvermittlung_candidate_idx" ON "festvermittlung" USING btree ("candidate_id");--> statement-breakpoint
CREATE INDEX "rapport_einsatz_idx" ON "rapport" USING btree ("einsatz_id","datum");--> statement-breakpoint
CREATE INDEX "regelwert_idx" ON "regelwert" USING btree ("tenant_id","schluessel","gav","gueltig_ab");--> statement-breakpoint
CREATE UNIQUE INDEX "vorschuss_nr_uq" ON "vorschuss" USING btree ("tenant_id","nr");--> statement-breakpoint
CREATE INDEX "vorschuss_candidate_idx" ON "vorschuss" USING btree ("candidate_id");