CREATE TABLE "application" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"nr" integer NOT NULL,
	"datum" date NOT NULL,
	"candidate_id" uuid NOT NULL,
	"vacancy_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"contact_id" uuid,
	"art" text NOT NULL,
	"status" text NOT NULL,
	"quelle" text DEFAULT '' NOT NULL,
	"bemerkung" text DEFAULT '' NOT NULL,
	"is_test" boolean DEFAULT false NOT NULL,
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "application_verlauf" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"am" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text NOT NULL,
	"bemerkung" text DEFAULT '' NOT NULL,
	"visum" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plz_koordinate" (
	"plz" text PRIMARY KEY NOT NULL,
	"orte" text[] NOT NULL,
	"kanton" text NOT NULL,
	"e" integer NOT NULL,
	"n" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vacancy" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"nr" integer NOT NULL,
	"datum" date NOT NULL,
	"bezeichnung" text NOT NULL,
	"kostenstelle_id" uuid,
	"stellenantritt" date,
	"stellenbeschrieb" text DEFAULT '' NOT NULL,
	"anforderungsprofil" text DEFAULT '' NOT NULL,
	"herkunft" text DEFAULT '' NOT NULL,
	"art" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'Offen' NOT NULL,
	"internet_export" boolean DEFAULT false NOT NULL,
	"export_am" timestamp with time zone,
	"berater_id" uuid,
	"geschlecht" text DEFAULT 'Keine Vorgabe' NOT NULL,
	"contact_id" uuid,
	"bemerkung_intern" text DEFAULT '' NOT NULL,
	"stellenprofil" text DEFAULT '' NOT NULL,
	"bewerberprofil" text DEFAULT '' NOT NULL,
	"is_test" boolean DEFAULT false NOT NULL,
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vacancy_beruf" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"vacancy_id" uuid NOT NULL,
	"beruf" text NOT NULL,
	"prio" text DEFAULT '' NOT NULL,
	"temp" boolean DEFAULT false NOT NULL,
	"th" boolean DEFAULT false NOT NULL,
	"fest" boolean DEFAULT false NOT NULL,
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "activity" ADD COLUMN "vacancy_id" uuid;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_candidate_id_candidate_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidate"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_vacancy_id_vacancy_id_fk" FOREIGN KEY ("vacancy_id") REFERENCES "public"."vacancy"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_contact_id_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contact"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_verlauf" ADD CONSTRAINT "application_verlauf_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_verlauf" ADD CONSTRAINT "application_verlauf_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vacancy" ADD CONSTRAINT "vacancy_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vacancy" ADD CONSTRAINT "vacancy_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vacancy" ADD CONSTRAINT "vacancy_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vacancy" ADD CONSTRAINT "vacancy_kostenstelle_id_kostenstelle_id_fk" FOREIGN KEY ("kostenstelle_id") REFERENCES "public"."kostenstelle"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vacancy" ADD CONSTRAINT "vacancy_berater_id_app_user_id_fk" FOREIGN KEY ("berater_id") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vacancy" ADD CONSTRAINT "vacancy_contact_id_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contact"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vacancy_beruf" ADD CONSTRAINT "vacancy_beruf_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vacancy_beruf" ADD CONSTRAINT "vacancy_beruf_vacancy_id_vacancy_id_fk" FOREIGN KEY ("vacancy_id") REFERENCES "public"."vacancy"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "application_nr_uq" ON "application" USING btree ("tenant_id","nr");--> statement-breakpoint
CREATE UNIQUE INDEX "application_einmal_uq" ON "application" USING btree ("candidate_id","vacancy_id","art");--> statement-breakpoint
CREATE INDEX "application_vacancy_idx" ON "application" USING btree ("vacancy_id");--> statement-breakpoint
CREATE INDEX "application_customer_idx" ON "application" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "application_verlauf_idx" ON "application_verlauf" USING btree ("application_id","am");--> statement-breakpoint
CREATE UNIQUE INDEX "vacancy_nr_uq" ON "vacancy" USING btree ("tenant_id","nr");--> statement-breakpoint
CREATE INDEX "vacancy_customer_idx" ON "vacancy" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "vacancy_beruf_idx" ON "vacancy_beruf" USING btree ("vacancy_id");--> statement-breakpoint
ALTER TABLE "activity" ADD CONSTRAINT "activity_vacancy_id_vacancy_id_fk" FOREIGN KEY ("vacancy_id") REFERENCES "public"."vacancy"("id") ON DELETE set null ON UPDATE no action;