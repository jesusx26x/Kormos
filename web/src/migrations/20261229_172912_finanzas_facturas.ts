import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_facturas_state" AS ENUM('borrador', 'emitida', 'anulada');
  CREATE TYPE "public"."enum_facturas_currency" AS ENUM('DOP', 'USD');
  CREATE TYPE "public"."enum_facturas_discount_type" AS ENUM('monto', 'porcentaje');
  CREATE TYPE "public"."enum_numeraciones_type" AS ENUM('factura', 'recibo');
  CREATE TABLE "facturas_lines" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"description" varchar NOT NULL,
  	"quantity" numeric NOT NULL,
  	"unit_price" numeric NOT NULL,
  	"amount" numeric NOT NULL
  );
  
  CREATE TABLE "facturas" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"concept" varchar NOT NULL,
  	"number" varchar,
  	"state" "enum_facturas_state" DEFAULT 'borrador' NOT NULL,
  	"company_id" integer NOT NULL,
  	"client_id" integer,
  	"client_name" varchar,
  	"project_id" integer,
  	"date" timestamp(3) with time zone,
  	"due_date" timestamp(3) with time zone,
  	"currency" "enum_facturas_currency" DEFAULT 'DOP' NOT NULL,
  	"discount_type" "enum_facturas_discount_type" DEFAULT 'monto' NOT NULL,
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
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "numeraciones" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"company_id" integer NOT NULL,
  	"type" "enum_numeraciones_type" NOT NULL,
  	"last" numeric NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "movimientos" ADD COLUMN "invoice_id" integer;
  ALTER TABLE "movimientos" ADD COLUMN "applied" numeric;
  ALTER TABLE "movimientos" ADD COLUMN "receipt_number" varchar;
  ALTER TABLE "movimientos" ADD COLUMN "receipt_pdf_id" integer;
  ALTER TABLE "proyectos_clientes" ADD COLUMN "deposit_percent" numeric;
  ALTER TABLE "empresas" ADD COLUMN "document_prefix" varchar;
  ALTER TABLE "empresas" ADD COLUMN "deposit_percent" numeric;
  ALTER TABLE "empresas" ADD COLUMN "payment_info" varchar;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "facturas_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "numeraciones_id" integer;
  ALTER TABLE "facturas_lines" ADD CONSTRAINT "facturas_lines_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."facturas"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "facturas" ADD CONSTRAINT "facturas_company_id_empresas_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."empresas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "facturas" ADD CONSTRAINT "facturas_client_id_clientes_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clientes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "facturas" ADD CONSTRAINT "facturas_project_id_proyectos_clientes_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."proyectos_clientes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "facturas" ADD CONSTRAINT "facturas_pdf_id_documentos_id_fk" FOREIGN KEY ("pdf_id") REFERENCES "public"."documentos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "facturas" ADD CONSTRAINT "facturas_replaces_id_facturas_id_fk" FOREIGN KEY ("replaces_id") REFERENCES "public"."facturas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "facturas" ADD CONSTRAINT "facturas_replaced_by_id_facturas_id_fk" FOREIGN KEY ("replaced_by_id") REFERENCES "public"."facturas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "numeraciones" ADD CONSTRAINT "numeraciones_company_id_empresas_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."empresas"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "facturas_lines_order_idx" ON "facturas_lines" USING btree ("_order");
  CREATE INDEX "facturas_lines_parent_id_idx" ON "facturas_lines" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "facturas_number_idx" ON "facturas" USING btree ("number");
  CREATE INDEX "facturas_state_idx" ON "facturas" USING btree ("state");
  CREATE INDEX "facturas_company_idx" ON "facturas" USING btree ("company_id");
  CREATE INDEX "facturas_client_idx" ON "facturas" USING btree ("client_id");
  CREATE INDEX "facturas_project_idx" ON "facturas" USING btree ("project_id");
  CREATE INDEX "facturas_date_idx" ON "facturas" USING btree ("date");
  CREATE INDEX "facturas_due_date_idx" ON "facturas" USING btree ("due_date");
  CREATE INDEX "facturas_pdf_idx" ON "facturas" USING btree ("pdf_id");
  CREATE INDEX "facturas_replaces_idx" ON "facturas" USING btree ("replaces_id");
  CREATE INDEX "facturas_replaced_by_idx" ON "facturas" USING btree ("replaced_by_id");
  CREATE UNIQUE INDEX "facturas_client_key_idx" ON "facturas" USING btree ("client_key");
  CREATE INDEX "facturas_updated_at_idx" ON "facturas" USING btree ("updated_at");
  CREATE INDEX "facturas_created_at_idx" ON "facturas" USING btree ("created_at");
  CREATE INDEX "numeraciones_company_idx" ON "numeraciones" USING btree ("company_id");
  CREATE INDEX "numeraciones_updated_at_idx" ON "numeraciones" USING btree ("updated_at");
  CREATE INDEX "numeraciones_created_at_idx" ON "numeraciones" USING btree ("created_at");
  CREATE UNIQUE INDEX "company_type_idx" ON "numeraciones" USING btree ("company_id","type");
  ALTER TABLE "movimientos" ADD CONSTRAINT "movimientos_invoice_id_facturas_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."facturas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "movimientos" ADD CONSTRAINT "movimientos_receipt_pdf_id_documentos_id_fk" FOREIGN KEY ("receipt_pdf_id") REFERENCES "public"."documentos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_facturas_fk" FOREIGN KEY ("facturas_id") REFERENCES "public"."facturas"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_numeraciones_fk" FOREIGN KEY ("numeraciones_id") REFERENCES "public"."numeraciones"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "movimientos_invoice_idx" ON "movimientos" USING btree ("invoice_id");
  CREATE UNIQUE INDEX "movimientos_receipt_number_idx" ON "movimientos" USING btree ("receipt_number");
  CREATE INDEX "movimientos_receipt_pdf_idx" ON "movimientos" USING btree ("receipt_pdf_id");
  CREATE UNIQUE INDEX "empresas_document_prefix_idx" ON "empresas" USING btree ("document_prefix");
  CREATE INDEX "payload_locked_documents_rels_facturas_id_idx" ON "payload_locked_documents_rels" USING btree ("facturas_id");
  CREATE INDEX "payload_locked_documents_rels_numeraciones_id_idx" ON "payload_locked_documents_rels" USING btree ("numeraciones_id");`)

  // Una factura emitida tampoco se borra ni se altera. Solo cambian su estado y los enlaces.
  await db.execute(sql`
  CREATE FUNCTION "public"."factura_protegida"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF TG_OP = 'TRUNCATE' THEN
      RAISE EXCEPTION 'Las facturas no se pueden vaciar.';
    END IF;
    IF OLD.state = 'borrador' THEN
      RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    END IF;
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Una factura emitida no se puede borrar: anúlala.';
    END IF;
    IF NEW.state = 'borrador' OR (OLD.state = 'anulada' AND NEW.state <> 'anulada') THEN
      RAISE EXCEPTION 'Una factura emitida o anulada no vuelve atrás.';
    END IF;
    IF (OLD.number, OLD.date, OLD.due_date, OLD.company_id, OLD.client_id, OLD.currency, OLD.subtotal, OLD.discount, OLD.total, OLD.snapshot, OLD.pdf_id, OLD.issued_by_name, OLD.issued_at)
       IS DISTINCT FROM
       (NEW.number, NEW.date, NEW.due_date, NEW.company_id, NEW.client_id, NEW.currency, NEW.subtotal, NEW.discount, NEW.total, NEW.snapshot, NEW.pdf_id, NEW.issued_by_name, NEW.issued_at) THEN
      RAISE EXCEPTION 'Los datos de una factura emitida no se pueden cambiar: corrígela o anúlala.';
    END IF;
    RETURN NEW;
  END;
  $$;
  CREATE TRIGGER "facturas_protegidas" BEFORE UPDATE OR DELETE ON "facturas" FOR EACH ROW EXECUTE FUNCTION "public"."factura_protegida"();
  CREATE TRIGGER "facturas_sin_vaciar" BEFORE TRUNCATE ON "facturas" FOR EACH STATEMENT EXECUTE FUNCTION "public"."factura_protegida"();

  CREATE FUNCTION "public"."recibo_protegido"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF OLD.receipt_number IS NOT NULL AND (OLD.receipt_number, OLD.receipt_pdf_id) IS DISTINCT FROM (NEW.receipt_number, NEW.receipt_pdf_id) THEN
      RAISE EXCEPTION 'Un recibo emitido no se puede cambiar.';
    END IF;
    RETURN NEW;
  END;
  $$;
  CREATE TRIGGER "recibos_protegidos" BEFORE UPDATE ON "movimientos" FOR EACH ROW EXECUTE FUNCTION "public"."recibo_protegido"();`)

  // Siglas para numerar. Se pueden cambiar en Finanzas → Empresas
  await db.execute(sql`
  UPDATE "empresas" SET "document_prefix" = CASE "brand" WHEN 'kormos' THEN 'KOR' WHEN 'arpad' THEN 'ARP' WHEN 'aracena' THEN 'ARA' END
  WHERE "brand" IS NOT NULL AND "document_prefix" IS NULL AND "id" IN (SELECT min("id") FROM "empresas" WHERE "brand" IS NOT NULL GROUP BY "brand");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP TRIGGER IF EXISTS "recibos_protegidos" ON "movimientos";
  DROP FUNCTION IF EXISTS "public"."recibo_protegido"();`)
  await db.execute(sql`
   ALTER TABLE "facturas_lines" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "facturas" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "numeraciones" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "facturas_lines" CASCADE;
  DROP TABLE "facturas" CASCADE;
  DROP FUNCTION IF EXISTS "public"."factura_protegida"();
  DROP TABLE "numeraciones" CASCADE;
  ALTER TABLE "movimientos" DROP CONSTRAINT IF EXISTS "movimientos_invoice_id_facturas_id_fk";
  
  ALTER TABLE "movimientos" DROP CONSTRAINT IF EXISTS "movimientos_receipt_pdf_id_documentos_id_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_facturas_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_numeraciones_fk";
  
  DROP INDEX "movimientos_invoice_idx";
  DROP INDEX "movimientos_receipt_number_idx";
  DROP INDEX "movimientos_receipt_pdf_idx";
  DROP INDEX "empresas_document_prefix_idx";
  DROP INDEX "payload_locked_documents_rels_facturas_id_idx";
  DROP INDEX "payload_locked_documents_rels_numeraciones_id_idx";
  ALTER TABLE "movimientos" DROP COLUMN "invoice_id";
  ALTER TABLE "movimientos" DROP COLUMN "applied";
  ALTER TABLE "movimientos" DROP COLUMN "receipt_number";
  ALTER TABLE "movimientos" DROP COLUMN "receipt_pdf_id";
  ALTER TABLE "proyectos_clientes" DROP COLUMN "deposit_percent";
  ALTER TABLE "empresas" DROP COLUMN "document_prefix";
  ALTER TABLE "empresas" DROP COLUMN "deposit_percent";
  ALTER TABLE "empresas" DROP COLUMN "payment_info";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "facturas_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "numeraciones_id";
  DROP TYPE "public"."enum_facturas_state";
  DROP TYPE "public"."enum_facturas_currency";
  DROP TYPE "public"."enum_facturas_discount_type";
  DROP TYPE "public"."enum_numeraciones_type";`)
}
