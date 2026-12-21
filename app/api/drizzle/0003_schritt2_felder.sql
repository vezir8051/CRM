CREATE TABLE "audit_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"visum" text NOT NULL,
	"am" timestamp with time zone DEFAULT now() NOT NULL,
	"aktion" text NOT NULL,
	"tabelle" text NOT NULL,
	"datensatz_id" uuid NOT NULL,
	"felder" text[] DEFAULT '{}'::text[] NOT NULL
);
--> statement-breakpoint
CREATE TABLE "candidate_beruf" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"beruf" text NOT NULL,
	"erlernt" boolean DEFAULT false NOT NULL,
	"faehigkeitsausweis" boolean DEFAULT false NOT NULL,
	"erwuenscht" boolean DEFAULT false NOT NULL,
	"bemerkung" text DEFAULT '' NOT NULL,
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "candidate_foto" (
	"candidate_id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"mime" text NOT NULL,
	"daten" "bytea" NOT NULL,
	"erfasst_am" timestamp with time zone DEFAULT now() NOT NULL,
	"erfasst_visum" text NOT NULL,
	"mutiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"mutiert_visum" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "activity" ADD COLUMN "faellig_am" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "activity" ADD COLUMN "erledigt" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "geschlecht" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "zusatz" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "strasse" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "hausnr" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "hausnr_zusatz" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "land" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "kanton" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "gemeinde_nr" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "zusatzadressen" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "geburtsdatum" date;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "ahv_nr" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "ahv_karte" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "nationalitaet" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "bewilligung" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "quellensteuer" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "bewilligung_bis" date;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "einreise" date;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "zwischenverdienst" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "kinder" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "kinder_anzahl" integer;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "alleinerziehend" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "zivilstand" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "zivilstand_ab" date;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "heimatort" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "sprache_dok" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "internet_export" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "export_nr" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "mailing" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "signaturmethode" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "personal_typ" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "lohn_selektion" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "lohnabrechnung_per" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "kontaktangaben" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "mobilitaet" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "fuehrerausweise" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "dsg_einwilligung" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "dsg_am" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "dsg_visum" text;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "externe_nr" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "mitarbeiterinfo" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "mitarbeiterprofil" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidate" ADD COLUMN "status_zeitraeume" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "handy" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "customer" ADD COLUMN "zusatz" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "customer" ADD COLUMN "strasse" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "customer" ADD COLUMN "hausnr" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "customer" ADD COLUMN "land" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "customer" ADD COLUMN "kanton" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "customer" ADD COLUMN "duns" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "customer" ADD COLUMN "zusatzadressen" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "customer" ADD COLUMN "branchen" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "customer" ADD COLUMN "dienstleistungen" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "customer" ADD COLUMN "gav" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "customer" ADD COLUMN "kategorie" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "customer" ADD COLUMN "faktura_per" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "customer" ADD COLUMN "mahnung_per" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "customer" ADD COLUMN "zusammenarbeitsvertrag" date;--> statement-breakpoint
ALTER TABLE "customer" ADD COLUMN "noga" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_beruf" ADD CONSTRAINT "candidate_beruf_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_beruf" ADD CONSTRAINT "candidate_beruf_candidate_id_candidate_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidate"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_foto" ADD CONSTRAINT "candidate_foto_candidate_id_candidate_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidate"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_foto" ADD CONSTRAINT "candidate_foto_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_log_datensatz_idx" ON "audit_log" USING btree ("tenant_id","datensatz_id","am");--> statement-breakpoint
CREATE INDEX "candidate_beruf_idx" ON "candidate_beruf" USING btree ("candidate_id");