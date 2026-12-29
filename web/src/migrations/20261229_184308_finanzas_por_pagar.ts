import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_cuentas_por_pagar_currency" AS ENUM('DOP', 'USD');
  CREATE TYPE "public"."enum_cuentas_por_pagar_state" AS ENUM('vigente', 'anulada');
  CREATE TABLE "cuentas_por_pagar" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"concept" varchar NOT NULL,
  	"supplier_id" integer NOT NULL,
  	"company_id" integer NOT NULL,
  	"project_id" integer,
  	"category_id" integer NOT NULL,
  	"date" timestamp(3) with time zone NOT NULL,
  	"due_date" timestamp(3) with time zone,
  	"total" numeric NOT NULL,
  	"currency" "enum_cuentas_por_pagar_currency" DEFAULT 'DOP' NOT NULL,
  	"rate" numeric DEFAULT 1 NOT NULL,
  	"supplier_document" varchar,
  	"notes" varchar,
  	"has_document" boolean DEFAULT false,
  	"state" "enum_cuentas_por_pagar_state" DEFAULT 'vigente' NOT NULL,
  	"registered_by_name" varchar NOT NULL,
  	"voided_by_name" varchar,
  	"voided_at" timestamp(3) with time zone,
  	"void_reason" varchar,
  	"client_key" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cuentas_por_pagar_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"documentos_id" integer
  );
  
  ALTER TABLE "movimientos" ADD COLUMN "payable_id" integer;
  ALTER TABLE "proyectos_clientes" ADD COLUMN "price" numeric;
  ALTER TABLE "proyectos_clientes" ADD COLUMN "budget" numeric;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "cuentas_por_pagar_id" integer;
  ALTER TABLE "cuentas_por_pagar" ADD CONSTRAINT "cuentas_por_pagar_supplier_id_proveedores_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."proveedores"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cuentas_por_pagar" ADD CONSTRAINT "cuentas_por_pagar_company_id_empresas_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."empresas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cuentas_por_pagar" ADD CONSTRAINT "cuentas_por_pagar_project_id_proyectos_clientes_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."proyectos_clientes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cuentas_por_pagar" ADD CONSTRAINT "cuentas_por_pagar_category_id_categorias_finanzas_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categorias_finanzas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cuentas_por_pagar_rels" ADD CONSTRAINT "cuentas_por_pagar_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."cuentas_por_pagar"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cuentas_por_pagar_rels" ADD CONSTRAINT "cuentas_por_pagar_rels_documentos_fk" FOREIGN KEY ("documentos_id") REFERENCES "public"."documentos"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "cuentas_por_pagar_supplier_idx" ON "cuentas_por_pagar" USING btree ("supplier_id");
  CREATE INDEX "cuentas_por_pagar_company_idx" ON "cuentas_por_pagar" USING btree ("company_id");
  CREATE INDEX "cuentas_por_pagar_project_idx" ON "cuentas_por_pagar" USING btree ("project_id");
  CREATE INDEX "cuentas_por_pagar_category_idx" ON "cuentas_por_pagar" USING btree ("category_id");
  CREATE INDEX "cuentas_por_pagar_date_idx" ON "cuentas_por_pagar" USING btree ("date");
  CREATE INDEX "cuentas_por_pagar_due_date_idx" ON "cuentas_por_pagar" USING btree ("due_date");
  CREATE INDEX "cuentas_por_pagar_state_idx" ON "cuentas_por_pagar" USING btree ("state");
  CREATE UNIQUE INDEX "cuentas_por_pagar_client_key_idx" ON "cuentas_por_pagar" USING btree ("client_key");
  CREATE INDEX "cuentas_por_pagar_updated_at_idx" ON "cuentas_por_pagar" USING btree ("updated_at");
  CREATE INDEX "cuentas_por_pagar_created_at_idx" ON "cuentas_por_pagar" USING btree ("created_at");
  CREATE INDEX "cuentas_por_pagar_rels_order_idx" ON "cuentas_por_pagar_rels" USING btree ("order");
  CREATE INDEX "cuentas_por_pagar_rels_parent_idx" ON "cuentas_por_pagar_rels" USING btree ("parent_id");
  CREATE INDEX "cuentas_por_pagar_rels_path_idx" ON "cuentas_por_pagar_rels" USING btree ("path");
  CREATE INDEX "cuentas_por_pagar_rels_documentos_id_idx" ON "cuentas_por_pagar_rels" USING btree ("documentos_id");
  ALTER TABLE "movimientos" ADD CONSTRAINT "movimientos_payable_id_cuentas_por_pagar_id_fk" FOREIGN KEY ("payable_id") REFERENCES "public"."cuentas_por_pagar"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_cuentas_por_pagar_fk" FOREIGN KEY ("cuentas_por_pagar_id") REFERENCES "public"."cuentas_por_pagar"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "movimientos_payable_idx" ON "movimientos" USING btree ("payable_id");
  CREATE INDEX "payload_locked_documents_rels_cuentas_por_pagar_id_idx" ON "payload_locked_documents_rels" USING btree ("cuentas_por_pagar_id");`)
  // Una cuenta por pagar se anula, no se borra, tampoco entrando a la base. Lo anulado no vuelve.
  await db.execute(sql`
  CREATE FUNCTION "public"."cuenta_por_pagar_protegida"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF TG_OP <> 'UPDATE' THEN
      RAISE EXCEPTION 'Las cuentas por pagar no se borran: se anulan.';
    END IF;
    IF OLD.state = 'anulada' AND (NEW.state, NEW.total, NEW.concept, NEW.supplier_id, NEW.void_reason, NEW.voided_by_name) IS DISTINCT FROM (OLD.state, OLD.total, OLD.concept, OLD.supplier_id, OLD.void_reason, OLD.voided_by_name) THEN
      RAISE EXCEPTION 'Una cuenta por pagar anulada no vuelve atrás.';
    END IF;
    RETURN NEW;
  END;
  $$;
  CREATE TRIGGER "cuentas_por_pagar_protegidas" BEFORE UPDATE OR DELETE ON "cuentas_por_pagar" FOR EACH ROW EXECUTE FUNCTION "public"."cuenta_por_pagar_protegida"();
  CREATE TRIGGER "cuentas_por_pagar_sin_vaciar" BEFORE TRUNCATE ON "cuentas_por_pagar" FOR EACH STATEMENT EXECUTE FUNCTION "public"."cuenta_por_pagar_protegida"();`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cuentas_por_pagar" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cuentas_por_pagar_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "cuentas_por_pagar" CASCADE;
  DROP TABLE "cuentas_por_pagar_rels" CASCADE;
  DROP FUNCTION IF EXISTS "public"."cuenta_por_pagar_protegida"();
  ALTER TABLE "movimientos" DROP CONSTRAINT IF EXISTS "movimientos_payable_id_cuentas_por_pagar_id_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_cuentas_por_pagar_fk";
  
  DROP INDEX "movimientos_payable_idx";
  DROP INDEX "payload_locked_documents_rels_cuentas_por_pagar_id_idx";
  ALTER TABLE "movimientos" DROP COLUMN "payable_id";
  ALTER TABLE "proyectos_clientes" DROP COLUMN "price";
  ALTER TABLE "proyectos_clientes" DROP COLUMN "budget";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "cuentas_por_pagar_id";
  DROP TYPE "public"."enum_cuentas_por_pagar_currency";
  DROP TYPE "public"."enum_cuentas_por_pagar_state";`)
}
