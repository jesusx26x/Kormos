import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Lo emitido no se borra ni se altera, tampoco entrando a la base. Solo cambian su
// estado y los enlaces. Una factura tampoco cambia de cotización.
const FROZEN = ["number", "date", "due_date", "company_id", "client_id", "currency", "subtotal", "discount", "total", "snapshot", "pdf_id", "issued_by_name", "issued_at"]
const protect = (name: string, one: string, many: string, columns: string[]) => {
  const list = (row: string) => columns.map((c) => `${row}.${c}`).join(', ')
  return sql.raw(`
  CREATE OR REPLACE FUNCTION "public"."${name}"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF TG_OP = 'TRUNCATE' THEN
      RAISE EXCEPTION 'Las ${many} no se pueden vaciar.';
    END IF;
    IF OLD.state = 'borrador' THEN
      RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    END IF;
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Una ${one} emitida no se puede borrar: anúlala.';
    END IF;
    IF NEW.state = 'borrador' OR (OLD.state = 'anulada' AND NEW.state <> 'anulada') THEN
      RAISE EXCEPTION 'Una ${one} emitida o anulada no vuelve atrás.';
    END IF;
    IF (${list('OLD')}) IS DISTINCT FROM (${list('NEW')}) THEN
      RAISE EXCEPTION 'Los datos de una ${one} emitida no se pueden cambiar: corrígela o anúlala.';
    END IF;
    RETURN NEW;
  END;
  $$;`)
}

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_cotizaciones_state" AS ENUM('borrador', 'emitida', 'aprobada', 'rechazada', 'anulada');
  CREATE TYPE "public"."enum_cotizaciones_currency" AS ENUM('DOP', 'USD');
  CREATE TYPE "public"."enum_cotizaciones_discount_type" AS ENUM('monto', 'porcentaje');
  ALTER TYPE "public"."enum_numeraciones_type" ADD VALUE 'cotizacion' BEFORE 'recibo';
  CREATE TABLE "cotizaciones_lines" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"description" varchar NOT NULL,
  	"quantity" numeric NOT NULL,
  	"unit_price" numeric NOT NULL,
  	"amount" numeric NOT NULL
  );
  
  CREATE TABLE "cotizaciones" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"concept" varchar NOT NULL,
  	"number" varchar,
  	"state" "enum_cotizaciones_state" DEFAULT 'borrador' NOT NULL,
  	"company_id" integer NOT NULL,
  	"client_id" integer,
  	"client_name" varchar,
  	"project_id" integer,
  	"date" timestamp(3) with time zone,
  	"due_date" timestamp(3) with time zone,
  	"currency" "enum_cotizaciones_currency" DEFAULT 'DOP' NOT NULL,
  	"discount_type" "enum_cotizaciones_discount_type" DEFAULT 'monto' NOT NULL,
  	"discount_value" numeric DEFAULT 0 NOT NULL,
  	"subtotal" numeric NOT NULL,
  	"discount" numeric NOT NULL,
  	"total" numeric NOT NULL,
  	"deposit_percent" numeric,
  	"terms" varchar,
  	"notes" varchar,
  	"snapshot" jsonb,
  	"pdf_id" integer,
  	"created_by_name" varchar NOT NULL,
  	"issued_by_name" varchar,
  	"issued_at" timestamp(3) with time zone,
  	"voided_by_name" varchar,
  	"voided_at" timestamp(3) with time zone,
  	"void_reason" varchar,
  	"last_sent_to" varchar,
  	"last_sent_at" timestamp(3) with time zone,
  	"replaces_id" integer,
  	"replaced_by_id" integer,
  	"client_key" varchar NOT NULL,
  	"delivery_time" varchar,
  	"answered_by_name" varchar,
  	"answered_at" timestamp(3) with time zone,
  	"answer_note" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "facturas" ADD COLUMN "quote_id" integer;
  ALTER TABLE "empresas" ADD COLUMN "instagram" varchar;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "cotizaciones_id" integer;
  ALTER TABLE "cotizaciones_lines" ADD CONSTRAINT "cotizaciones_lines_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."cotizaciones"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_company_id_empresas_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."empresas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_client_id_clientes_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clientes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_project_id_proyectos_clientes_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."proyectos_clientes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_pdf_id_documentos_id_fk" FOREIGN KEY ("pdf_id") REFERENCES "public"."documentos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_replaces_id_cotizaciones_id_fk" FOREIGN KEY ("replaces_id") REFERENCES "public"."cotizaciones"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_replaced_by_id_cotizaciones_id_fk" FOREIGN KEY ("replaced_by_id") REFERENCES "public"."cotizaciones"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "cotizaciones_lines_order_idx" ON "cotizaciones_lines" USING btree ("_order");
  CREATE INDEX "cotizaciones_lines_parent_id_idx" ON "cotizaciones_lines" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "cotizaciones_number_idx" ON "cotizaciones" USING btree ("number");
  CREATE INDEX "cotizaciones_state_idx" ON "cotizaciones" USING btree ("state");
  CREATE INDEX "cotizaciones_company_idx" ON "cotizaciones" USING btree ("company_id");
  CREATE INDEX "cotizaciones_client_idx" ON "cotizaciones" USING btree ("client_id");
  CREATE INDEX "cotizaciones_project_idx" ON "cotizaciones" USING btree ("project_id");
  CREATE INDEX "cotizaciones_date_idx" ON "cotizaciones" USING btree ("date");
  CREATE INDEX "cotizaciones_due_date_idx" ON "cotizaciones" USING btree ("due_date");
  CREATE INDEX "cotizaciones_pdf_idx" ON "cotizaciones" USING btree ("pdf_id");
  CREATE INDEX "cotizaciones_replaces_idx" ON "cotizaciones" USING btree ("replaces_id");
  CREATE INDEX "cotizaciones_replaced_by_idx" ON "cotizaciones" USING btree ("replaced_by_id");
  CREATE UNIQUE INDEX "cotizaciones_client_key_idx" ON "cotizaciones" USING btree ("client_key");
  CREATE INDEX "cotizaciones_updated_at_idx" ON "cotizaciones" USING btree ("updated_at");
  CREATE INDEX "cotizaciones_created_at_idx" ON "cotizaciones" USING btree ("created_at");
  ALTER TABLE "facturas" ADD CONSTRAINT "facturas_quote_id_cotizaciones_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."cotizaciones"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_cotizaciones_fk" FOREIGN KEY ("cotizaciones_id") REFERENCES "public"."cotizaciones"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "facturas_quote_idx" ON "facturas" USING btree ("quote_id");
  CREATE INDEX "payload_locked_documents_rels_cotizaciones_id_idx" ON "payload_locked_documents_rels" USING btree ("cotizaciones_id");`)

  await db.execute(protect('factura_protegida', 'factura', 'facturas', [...FROZEN, 'quote_id']))
  await db.execute(protect('cotizacion_protegida', 'cotización', 'cotizaciones', FROZEN))
  await db.execute(sql`
  CREATE TRIGGER "cotizaciones_protegidas" BEFORE UPDATE OR DELETE ON "cotizaciones" FOR EACH ROW EXECUTE FUNCTION "public"."cotizacion_protegida"();
  CREATE TRIGGER "cotizaciones_sin_vaciar" BEFORE TRUNCATE ON "cotizaciones" FOR EACH STATEMENT EXECUTE FUNCTION "public"."cotizacion_protegida"();`)

  // Los datos de contacto que el sitio ya publica. Lo demás se escribe en Finanzas → Empresas
  await db.execute(sql`
  UPDATE "empresas" SET
    "phone" = COALESCE("phone", '849-472-2473'),
    "instagram" = CASE "brand" WHEN 'arpad' THEN 'arpadstudio_' WHEN 'kormos' THEN 'kormos.rd' WHEN 'aracena' THEN 'aracenastudio_' END,
    "email" = COALESCE("email", CASE "brand" WHEN 'kormos' THEN 'kormosfurniture@gmail.com' END)
  WHERE "brand" IS NOT NULL;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(protect('factura_protegida', 'factura', 'facturas', FROZEN))
  await db.execute(sql`
   ALTER TABLE "cotizaciones_lines" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cotizaciones" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "cotizaciones_lines" CASCADE;
  DROP TABLE "cotizaciones" CASCADE;
  DROP FUNCTION IF EXISTS "public"."cotizacion_protegida"();
  DELETE FROM "numeraciones" WHERE "type" = 'cotizacion';
  ALTER TABLE "facturas" DROP CONSTRAINT IF EXISTS "facturas_quote_id_cotizaciones_id_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_cotizaciones_fk";
  
  ALTER TABLE "numeraciones" ALTER COLUMN "type" SET DATA TYPE text;
  DROP TYPE "public"."enum_numeraciones_type";
  CREATE TYPE "public"."enum_numeraciones_type" AS ENUM('factura', 'recibo');
  ALTER TABLE "numeraciones" ALTER COLUMN "type" SET DATA TYPE "public"."enum_numeraciones_type" USING "type"::"public"."enum_numeraciones_type";
  DROP INDEX "facturas_quote_idx";
  DROP INDEX "payload_locked_documents_rels_cotizaciones_id_idx";
  ALTER TABLE "facturas" DROP COLUMN "quote_id";
  ALTER TABLE "empresas" DROP COLUMN "instagram";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "cotizaciones_id";
  DROP TYPE "public"."enum_cotizaciones_state";
  DROP TYPE "public"."enum_cotizaciones_currency";
  DROP TYPE "public"."enum_cotizaciones_discount_type";`)
}
