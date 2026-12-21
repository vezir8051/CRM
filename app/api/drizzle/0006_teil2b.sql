CREATE TABLE "candidate_teil" (
	"tenant_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"teil" text NOT NULL,
	"daten" jsonb NOT NULL,
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL,
	CONSTRAINT "candidate_teil_candidate_id_teil_pk" PRIMARY KEY("candidate_id","teil")
);
--> statement-breakpoint
CREATE TABLE "customer_teil" (
	"tenant_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"teil" text NOT NULL,
	"daten" jsonb NOT NULL,
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL,
	CONSTRAINT "customer_teil_customer_id_teil_pk" PRIMARY KEY("customer_id","teil")
);
--> statement-breakpoint
CREATE TABLE "kostenstelle" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"bezeichnung" text NOT NULL,
	"adresse" text DEFAULT '' NOT NULL,
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lohndaten" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"nr" integer NOT NULL,
	"lohnart" text NOT NULL,
	"anzahl" numeric(12, 4),
	"ansatz" numeric(14, 4),
	"betrag" numeric(14, 2),
	"wiederkehrend" boolean DEFAULT false NOT NULL,
	"einheit" text DEFAULT '' NOT NULL,
	"lohnperiode" text DEFAULT '' NOT NULL,
	"leistungsjahr" integer,
	"vertrag" text DEFAULT '' NOT NULL,
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "zustaendigkeit" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "titel" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "geburtstag" date;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "adressat_fuer" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "mailing" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "bulletin" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "newsletter" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "fax" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "linkedin" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "gesuchte_berufe" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "bemerkungen" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate_teil" ADD CONSTRAINT "candidate_teil_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_teil" ADD CONSTRAINT "candidate_teil_candidate_id_candidate_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidate"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_teil" ADD CONSTRAINT "customer_teil_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_teil" ADD CONSTRAINT "customer_teil_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kostenstelle" ADD CONSTRAINT "kostenstelle_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kostenstelle" ADD CONSTRAINT "kostenstelle_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lohndaten" ADD CONSTRAINT "lohndaten_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lohndaten" ADD CONSTRAINT "lohndaten_candidate_id_candidate_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidate"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lohndaten" ADD CONSTRAINT "lohndaten_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "kostenstelle_customer_idx" ON "kostenstelle" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "lohndaten_nr_uq" ON "lohndaten" USING btree ("tenant_id","nr");--> statement-breakpoint
CREATE INDEX "lohndaten_candidate_idx" ON "lohndaten" USING btree ("candidate_id");