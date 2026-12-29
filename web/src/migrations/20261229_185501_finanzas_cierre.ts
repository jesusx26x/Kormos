import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_cierres_state" AS ENUM('cerrado', 'reabierto');
  CREATE TABLE "cierres" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"company_id" integer NOT NULL,
  	"month" varchar NOT NULL,
  	"state" "enum_cierres_state" NOT NULL,
  	"income" numeric NOT NULL,
  	"expense" numeric NOT NULL,
  	"result" numeric NOT NULL,
  	"contributed" numeric NOT NULL,
  	"withdrawn" numeric NOT NULL,
  	"pdf_id" integer NOT NULL,
  	"closed_by_name" varchar NOT NULL,
  	"closed_at" timestamp(3) with time zone NOT NULL,
  	"reopened_by_name" varchar,
  	"reopened_at" timestamp(3) with time zone,
  	"reopen_reason" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "conciliaciones" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar NOT NULL,
  	"account_id" integer NOT NULL,
  	"movement_id" integer NOT NULL,
  	"checked_by_name" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "cierres_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "conciliaciones_id" integer;
  ALTER TABLE "cierres" ADD CONSTRAINT "cierres_company_id_empresas_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."empresas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cierres" ADD CONSTRAINT "cierres_pdf_id_documentos_id_fk" FOREIGN KEY ("pdf_id") REFERENCES "public"."documentos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "conciliaciones" ADD CONSTRAINT "conciliaciones_account_id_cuentas_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."cuentas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "conciliaciones" ADD CONSTRAINT "conciliaciones_movement_id_movimientos_id_fk" FOREIGN KEY ("movement_id") REFERENCES "public"."movimientos"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "cierres_company_idx" ON "cierres" USING btree ("company_id");
  CREATE INDEX "cierres_month_idx" ON "cierres" USING btree ("month");
  CREATE INDEX "cierres_pdf_idx" ON "cierres" USING btree ("pdf_id");
  CREATE INDEX "cierres_updated_at_idx" ON "cierres" USING btree ("updated_at");
  CREATE INDEX "cierres_created_at_idx" ON "cierres" USING btree ("created_at");
  CREATE UNIQUE INDEX "conciliaciones_key_idx" ON "conciliaciones" USING btree ("key");
  CREATE INDEX "conciliaciones_account_idx" ON "conciliaciones" USING btree ("account_id");
  CREATE INDEX "conciliaciones_movement_idx" ON "conciliaciones" USING btree ("movement_id");
  CREATE INDEX "conciliaciones_updated_at_idx" ON "conciliaciones" USING btree ("updated_at");
  CREATE INDEX "conciliaciones_created_at_idx" ON "conciliaciones" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_cierres_fk" FOREIGN KEY ("cierres_id") REFERENCES "public"."cierres"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_conciliaciones_fk" FOREIGN KEY ("conciliaciones_id") REFERENCES "public"."conciliaciones"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_cierres_id_idx" ON "payload_locked_documents_rels" USING btree ("cierres_id");
  CREATE INDEX "payload_locked_documents_rels_conciliaciones_id_idx" ON "payload_locked_documents_rels" USING btree ("conciliaciones_id");`)
  await db.execute(sql`
  -- Un solo cierre vigente por empresa y mes; los reabiertos se conservan
  CREATE UNIQUE INDEX "cierres_uno_vigente" ON "cierres" ("company_id", "month") WHERE "state" = 'cerrado';

  -- Última defensa: ni una línea del libro entra en un mes cerrado, tampoco entrando a la base
  CREATE FUNCTION "public"."mes_cerrado"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF EXISTS (SELECT 1 FROM "public"."cierres" c WHERE c.company_id = NEW.company_id AND c.state = 'cerrado' AND c.month >= to_char(NEW.date AT TIME ZONE 'UTC', 'YYYY-MM')) THEN
      RAISE EXCEPTION 'Ese mes ya está cerrado.';
    END IF;
    RETURN NEW;
  END;
  $$;
  CREATE TRIGGER "libro_mes_cerrado" BEFORE INSERT ON "libro" FOR EACH ROW EXECUTE FUNCTION "public"."mes_cerrado"();

  CREATE FUNCTION "public"."cierre_protegido"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF TG_OP <> 'UPDATE' THEN
      RAISE EXCEPTION 'Los cierres no se borran: se reabren.';
    END IF;
    IF OLD.state = 'reabierto' OR (NEW.company_id, NEW.month, NEW.income, NEW.expense, NEW.result, NEW.contributed, NEW.withdrawn, NEW.pdf_id, NEW.closed_by_name, NEW.closed_at) IS DISTINCT FROM (OLD.company_id, OLD.month, OLD.income, OLD.expense, OLD.result, OLD.contributed, OLD.withdrawn, OLD.pdf_id, OLD.closed_by_name, OLD.closed_at) THEN
      RAISE EXCEPTION 'Un cierre guardado no se cambia.';
    END IF;
    RETURN NEW;
  END;
  $$;
  CREATE TRIGGER "cierres_protegidos" BEFORE UPDATE OR DELETE ON "cierres" FOR EACH ROW EXECUTE FUNCTION "public"."cierre_protegido"();
  CREATE TRIGGER "cierres_sin_vaciar" BEFORE TRUNCATE ON "cierres" FOR EACH STATEMENT EXECUTE FUNCTION "public"."cierre_protegido"();`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP TRIGGER IF EXISTS "libro_mes_cerrado" ON "libro";
  DROP FUNCTION IF EXISTS "public"."mes_cerrado"();`)
  await db.execute(sql`
   ALTER TABLE "cierres" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "conciliaciones" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "cierres" CASCADE;
  DROP FUNCTION IF EXISTS "public"."cierre_protegido"();
  DROP TABLE "conciliaciones" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_cierres_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_conciliaciones_fk";
  
  DROP INDEX "payload_locked_documents_rels_cierres_id_idx";
  DROP INDEX "payload_locked_documents_rels_conciliaciones_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "cierres_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "conciliaciones_id";
  DROP TYPE "public"."enum_cierres_state";`)
}
