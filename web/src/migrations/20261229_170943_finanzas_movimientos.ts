import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_movimientos_kind" AS ENUM('gasto', 'ingreso', 'transferencia', 'entre-empresas', 'aporte', 'retiro');
  CREATE TYPE "public"."enum_movimientos_currency" AS ENUM('DOP', 'USD');
  CREATE TYPE "public"."enum_movimientos_method" AS ENUM('transferencia', 'efectivo', 'tarjeta', 'cheque', 'otra');
  CREATE TYPE "public"."enum_movimientos_state" AS ENUM('por-aprobar', 'aprobado', 'confirmado', 'anulado');
  CREATE TYPE "public"."enum_proyectos_clientes_status" AS ENUM('en-curso', 'en-pausa', 'terminado', 'cancelado');
  CREATE TYPE "public"."enum_cuentas_type" AS ENUM('banco', 'efectivo', 'tarjeta');
  CREATE TYPE "public"."enum_cuentas_currency" AS ENUM('DOP', 'USD');
  CREATE TYPE "public"."enum_categorias_finanzas_type" AS ENUM('gasto', 'ingreso');
  CREATE TYPE "public"."enum_empresas_brand" AS ENUM('arpad', 'kormos', 'aracena');
  CREATE TYPE "public"."enum_libro_kind" AS ENUM('gasto', 'ingreso', 'transferencia', 'entre-empresas', 'aporte', 'retiro');
  CREATE TYPE "public"."enum_libro_book" AS ENUM('caja', 'resultado', 'socios', 'entre-empresas');
  CREATE TABLE "movimientos_splits" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"company_id" integer NOT NULL,
  	"project_id" integer,
  	"amount" numeric NOT NULL
  );
  
  CREATE TABLE "movimientos" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"concept" varchar NOT NULL,
  	"date" timestamp(3) with time zone NOT NULL,
  	"kind" "enum_movimientos_kind" NOT NULL,
  	"amount" numeric NOT NULL,
  	"currency" "enum_movimientos_currency" NOT NULL,
  	"rate" numeric NOT NULL,
  	"company_id" integer NOT NULL,
  	"account_id" integer NOT NULL,
  	"to_company_id" integer,
  	"to_account_id" integer,
  	"to_amount" numeric,
  	"category_id" integer,
  	"supplier_id" integer,
  	"client_id" integer,
  	"partner_id" integer,
  	"partner_name" varchar,
  	"method" "enum_movimientos_method",
  	"reference" varchar,
  	"supplier_document" varchar,
  	"tax" numeric,
  	"notes" varchar,
  	"has_document" boolean DEFAULT false,
  	"state" "enum_movimientos_state" DEFAULT 'confirmado' NOT NULL,
  	"registered_by_id" integer,
  	"registered_by_name" varchar NOT NULL,
  	"approved_by_name" varchar,
  	"approved_at" timestamp(3) with time zone,
  	"approval_note" varchar,
  	"voided_by_name" varchar,
  	"voided_at" timestamp(3) with time zone,
  	"void_reason" varchar,
  	"replaces_id" integer,
  	"replaced_by_id" integer,
  	"client_key" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "movimientos_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"documentos_id" integer
  );
  
  CREATE TABLE "proyectos_clientes" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"company_id" integer NOT NULL,
  	"client_id" integer,
  	"status" "enum_proyectos_clientes_status" DEFAULT 'en-curso' NOT NULL,
  	"start_date" timestamp(3) with time zone,
  	"notes" varchar,
  	"active" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "clientes" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"phone" varchar,
  	"email" varchar,
  	"address" varchar,
  	"tax_id" varchar,
  	"notes" varchar,
  	"active" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "proveedores" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"phone" varchar,
  	"email" varchar,
  	"address" varchar,
  	"tax_id" varchar,
  	"notes" varchar,
  	"active" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cuentas" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"type" "enum_cuentas_type" DEFAULT 'banco' NOT NULL,
  	"currency" "enum_cuentas_currency" DEFAULT 'DOP' NOT NULL,
  	"bank" varchar,
  	"last_digits" varchar,
  	"holder" varchar,
  	"notes" varchar,
  	"active" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "categorias_finanzas" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"type" "enum_categorias_finanzas_type" DEFAULT 'gasto' NOT NULL,
  	"active" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "empresas" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"brand" "enum_empresas_brand",
  	"legal_name" varchar,
  	"tax_id" varchar,
  	"phone" varchar,
  	"email" varchar,
  	"address" varchar,
  	"active" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "libro" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar NOT NULL,
  	"movement_id" integer NOT NULL,
  	"kind" "enum_libro_kind" NOT NULL,
  	"book" "enum_libro_book" NOT NULL,
  	"date" timestamp(3) with time zone NOT NULL,
  	"company_id" integer NOT NULL,
  	"counterparty_id" integer,
  	"account_id" integer,
  	"project_id" integer,
  	"category_id" integer,
  	"amount" numeric NOT NULL,
  	"native" numeric,
  	"currency" varchar,
  	"reversal" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "movimientos_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "proyectos_clientes_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "clientes_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "proveedores_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "cuentas_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "categorias_finanzas_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "empresas_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "libro_id" integer;
  ALTER TABLE "movimientos_splits" ADD CONSTRAINT "movimientos_splits_company_id_empresas_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."empresas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "movimientos_splits" ADD CONSTRAINT "movimientos_splits_project_id_proyectos_clientes_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."proyectos_clientes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "movimientos_splits" ADD CONSTRAINT "movimientos_splits_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."movimientos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "movimientos" ADD CONSTRAINT "movimientos_company_id_empresas_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."empresas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "movimientos" ADD CONSTRAINT "movimientos_account_id_cuentas_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."cuentas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "movimientos" ADD CONSTRAINT "movimientos_to_company_id_empresas_id_fk" FOREIGN KEY ("to_company_id") REFERENCES "public"."empresas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "movimientos" ADD CONSTRAINT "movimientos_to_account_id_cuentas_id_fk" FOREIGN KEY ("to_account_id") REFERENCES "public"."cuentas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "movimientos" ADD CONSTRAINT "movimientos_category_id_categorias_finanzas_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categorias_finanzas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "movimientos" ADD CONSTRAINT "movimientos_supplier_id_proveedores_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."proveedores"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "movimientos" ADD CONSTRAINT "movimientos_client_id_clientes_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clientes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "movimientos" ADD CONSTRAINT "movimientos_partner_id_usuarios_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "movimientos" ADD CONSTRAINT "movimientos_registered_by_id_usuarios_id_fk" FOREIGN KEY ("registered_by_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "movimientos" ADD CONSTRAINT "movimientos_replaces_id_movimientos_id_fk" FOREIGN KEY ("replaces_id") REFERENCES "public"."movimientos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "movimientos" ADD CONSTRAINT "movimientos_replaced_by_id_movimientos_id_fk" FOREIGN KEY ("replaced_by_id") REFERENCES "public"."movimientos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "movimientos_rels" ADD CONSTRAINT "movimientos_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."movimientos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "movimientos_rels" ADD CONSTRAINT "movimientos_rels_documentos_fk" FOREIGN KEY ("documentos_id") REFERENCES "public"."documentos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "proyectos_clientes" ADD CONSTRAINT "proyectos_clientes_company_id_empresas_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."empresas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "proyectos_clientes" ADD CONSTRAINT "proyectos_clientes_client_id_clientes_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clientes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "libro" ADD CONSTRAINT "libro_movement_id_movimientos_id_fk" FOREIGN KEY ("movement_id") REFERENCES "public"."movimientos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "libro" ADD CONSTRAINT "libro_company_id_empresas_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."empresas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "libro" ADD CONSTRAINT "libro_counterparty_id_empresas_id_fk" FOREIGN KEY ("counterparty_id") REFERENCES "public"."empresas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "libro" ADD CONSTRAINT "libro_account_id_cuentas_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."cuentas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "libro" ADD CONSTRAINT "libro_project_id_proyectos_clientes_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."proyectos_clientes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "libro" ADD CONSTRAINT "libro_category_id_categorias_finanzas_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categorias_finanzas"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "movimientos_splits_order_idx" ON "movimientos_splits" USING btree ("_order");
  CREATE INDEX "movimientos_splits_parent_id_idx" ON "movimientos_splits" USING btree ("_parent_id");
  CREATE INDEX "movimientos_splits_company_idx" ON "movimientos_splits" USING btree ("company_id");
  CREATE INDEX "movimientos_splits_project_idx" ON "movimientos_splits" USING btree ("project_id");
  CREATE INDEX "movimientos_date_idx" ON "movimientos" USING btree ("date");
  CREATE INDEX "movimientos_kind_idx" ON "movimientos" USING btree ("kind");
  CREATE INDEX "movimientos_company_idx" ON "movimientos" USING btree ("company_id");
  CREATE INDEX "movimientos_account_idx" ON "movimientos" USING btree ("account_id");
  CREATE INDEX "movimientos_to_company_idx" ON "movimientos" USING btree ("to_company_id");
  CREATE INDEX "movimientos_to_account_idx" ON "movimientos" USING btree ("to_account_id");
  CREATE INDEX "movimientos_category_idx" ON "movimientos" USING btree ("category_id");
  CREATE INDEX "movimientos_supplier_idx" ON "movimientos" USING btree ("supplier_id");
  CREATE INDEX "movimientos_client_idx" ON "movimientos" USING btree ("client_id");
  CREATE INDEX "movimientos_partner_idx" ON "movimientos" USING btree ("partner_id");
  CREATE INDEX "movimientos_has_document_idx" ON "movimientos" USING btree ("has_document");
  CREATE INDEX "movimientos_state_idx" ON "movimientos" USING btree ("state");
  CREATE INDEX "movimientos_registered_by_idx" ON "movimientos" USING btree ("registered_by_id");
  CREATE INDEX "movimientos_replaces_idx" ON "movimientos" USING btree ("replaces_id");
  CREATE INDEX "movimientos_replaced_by_idx" ON "movimientos" USING btree ("replaced_by_id");
  CREATE UNIQUE INDEX "movimientos_client_key_idx" ON "movimientos" USING btree ("client_key");
  CREATE INDEX "movimientos_updated_at_idx" ON "movimientos" USING btree ("updated_at");
  CREATE INDEX "movimientos_created_at_idx" ON "movimientos" USING btree ("created_at");
  CREATE INDEX "movimientos_rels_order_idx" ON "movimientos_rels" USING btree ("order");
  CREATE INDEX "movimientos_rels_parent_idx" ON "movimientos_rels" USING btree ("parent_id");
  CREATE INDEX "movimientos_rels_path_idx" ON "movimientos_rels" USING btree ("path");
  CREATE INDEX "movimientos_rels_documentos_id_idx" ON "movimientos_rels" USING btree ("documentos_id");
  CREATE INDEX "proyectos_clientes_name_idx" ON "proyectos_clientes" USING btree ("name");
  CREATE INDEX "proyectos_clientes_company_idx" ON "proyectos_clientes" USING btree ("company_id");
  CREATE INDEX "proyectos_clientes_client_idx" ON "proyectos_clientes" USING btree ("client_id");
  CREATE INDEX "proyectos_clientes_status_idx" ON "proyectos_clientes" USING btree ("status");
  CREATE INDEX "proyectos_clientes_active_idx" ON "proyectos_clientes" USING btree ("active");
  CREATE INDEX "proyectos_clientes_updated_at_idx" ON "proyectos_clientes" USING btree ("updated_at");
  CREATE INDEX "proyectos_clientes_created_at_idx" ON "proyectos_clientes" USING btree ("created_at");
  CREATE INDEX "clientes_name_idx" ON "clientes" USING btree ("name");
  CREATE INDEX "clientes_active_idx" ON "clientes" USING btree ("active");
  CREATE INDEX "clientes_updated_at_idx" ON "clientes" USING btree ("updated_at");
  CREATE INDEX "clientes_created_at_idx" ON "clientes" USING btree ("created_at");
  CREATE INDEX "proveedores_name_idx" ON "proveedores" USING btree ("name");
  CREATE INDEX "proveedores_active_idx" ON "proveedores" USING btree ("active");
  CREATE INDEX "proveedores_updated_at_idx" ON "proveedores" USING btree ("updated_at");
  CREATE INDEX "proveedores_created_at_idx" ON "proveedores" USING btree ("created_at");
  CREATE UNIQUE INDEX "cuentas_name_idx" ON "cuentas" USING btree ("name");
  CREATE INDEX "cuentas_active_idx" ON "cuentas" USING btree ("active");
  CREATE INDEX "cuentas_updated_at_idx" ON "cuentas" USING btree ("updated_at");
  CREATE INDEX "cuentas_created_at_idx" ON "cuentas" USING btree ("created_at");
  CREATE INDEX "categorias_finanzas_type_idx" ON "categorias_finanzas" USING btree ("type");
  CREATE INDEX "categorias_finanzas_active_idx" ON "categorias_finanzas" USING btree ("active");
  CREATE INDEX "categorias_finanzas_updated_at_idx" ON "categorias_finanzas" USING btree ("updated_at");
  CREATE INDEX "categorias_finanzas_created_at_idx" ON "categorias_finanzas" USING btree ("created_at");
  CREATE UNIQUE INDEX "empresas_name_idx" ON "empresas" USING btree ("name");
  CREATE INDEX "empresas_active_idx" ON "empresas" USING btree ("active");
  CREATE INDEX "empresas_updated_at_idx" ON "empresas" USING btree ("updated_at");
  CREATE INDEX "empresas_created_at_idx" ON "empresas" USING btree ("created_at");
  CREATE UNIQUE INDEX "libro_key_idx" ON "libro" USING btree ("key");
  CREATE INDEX "libro_movement_idx" ON "libro" USING btree ("movement_id");
  CREATE INDEX "libro_book_idx" ON "libro" USING btree ("book");
  CREATE INDEX "libro_date_idx" ON "libro" USING btree ("date");
  CREATE INDEX "libro_company_idx" ON "libro" USING btree ("company_id");
  CREATE INDEX "libro_counterparty_idx" ON "libro" USING btree ("counterparty_id");
  CREATE INDEX "libro_account_idx" ON "libro" USING btree ("account_id");
  CREATE INDEX "libro_project_idx" ON "libro" USING btree ("project_id");
  CREATE INDEX "libro_category_idx" ON "libro" USING btree ("category_id");
  CREATE INDEX "libro_updated_at_idx" ON "libro" USING btree ("updated_at");
  CREATE INDEX "libro_created_at_idx" ON "libro" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_movimientos_fk" FOREIGN KEY ("movimientos_id") REFERENCES "public"."movimientos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_proyectos_clientes_fk" FOREIGN KEY ("proyectos_clientes_id") REFERENCES "public"."proyectos_clientes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_clientes_fk" FOREIGN KEY ("clientes_id") REFERENCES "public"."clientes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_proveedores_fk" FOREIGN KEY ("proveedores_id") REFERENCES "public"."proveedores"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_cuentas_fk" FOREIGN KEY ("cuentas_id") REFERENCES "public"."cuentas"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_categorias_finanzas_fk" FOREIGN KEY ("categorias_finanzas_id") REFERENCES "public"."categorias_finanzas"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_empresas_fk" FOREIGN KEY ("empresas_id") REFERENCES "public"."empresas"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_libro_fk" FOREIGN KEY ("libro_id") REFERENCES "public"."libro"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_movimientos_id_idx" ON "payload_locked_documents_rels" USING btree ("movimientos_id");
  CREATE INDEX "payload_locked_documents_rels_proyectos_clientes_id_idx" ON "payload_locked_documents_rels" USING btree ("proyectos_clientes_id");
  CREATE INDEX "payload_locked_documents_rels_clientes_id_idx" ON "payload_locked_documents_rels" USING btree ("clientes_id");
  CREATE INDEX "payload_locked_documents_rels_proveedores_id_idx" ON "payload_locked_documents_rels" USING btree ("proveedores_id");
  CREATE INDEX "payload_locked_documents_rels_cuentas_id_idx" ON "payload_locked_documents_rels" USING btree ("cuentas_id");
  CREATE INDEX "payload_locked_documents_rels_categorias_finanzas_id_idx" ON "payload_locked_documents_rels" USING btree ("categorias_finanzas_id");
  CREATE INDEX "payload_locked_documents_rels_empresas_id_idx" ON "payload_locked_documents_rels" USING btree ("empresas_id");
  CREATE INDEX "payload_locked_documents_rels_libro_id_idx" ON "payload_locked_documents_rels" USING btree ("libro_id");`)

  // Lo confirmado no se borra ni se altera. Lo impide la base misma, no solo el panel.
  await db.execute(sql`
  CREATE FUNCTION "public"."libro_inmutable"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    RAISE EXCEPTION 'El libro no se puede modificar ni borrar: anula el movimiento.';
  END;
  $$;
  CREATE TRIGGER "libro_sin_cambios" BEFORE UPDATE OR DELETE ON "libro" FOR EACH ROW EXECUTE FUNCTION "public"."libro_inmutable"();
  CREATE TRIGGER "libro_sin_vaciar" BEFORE TRUNCATE ON "libro" FOR EACH STATEMENT EXECUTE FUNCTION "public"."libro_inmutable"();

  CREATE FUNCTION "public"."movimiento_protegido"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF TG_OP <> 'UPDATE' THEN
      RAISE EXCEPTION 'Un movimiento no se puede borrar: anúlalo.';
    END IF;
    IF OLD.state = 'anulado' AND NEW.state <> 'anulado' THEN
      RAISE EXCEPTION 'Un movimiento anulado no se puede recuperar: registra uno nuevo.';
    END IF;
    IF (OLD.kind, OLD.date, OLD.amount, OLD.currency, OLD.rate, OLD.company_id, OLD.account_id, OLD.to_company_id, OLD.to_account_id, OLD.to_amount, OLD.registered_by_name)
       IS DISTINCT FROM
       (NEW.kind, NEW.date, NEW.amount, NEW.currency, NEW.rate, NEW.company_id, NEW.account_id, NEW.to_company_id, NEW.to_account_id, NEW.to_amount, NEW.registered_by_name) THEN
      RAISE EXCEPTION 'Los datos de un movimiento no se pueden cambiar: corrígelo o anúlalo.';
    END IF;
    RETURN NEW;
  END;
  $$;
  CREATE TRIGGER "movimientos_protegidos" BEFORE UPDATE OR DELETE ON "movimientos" FOR EACH ROW EXECUTE FUNCTION "public"."movimiento_protegido"();
  CREATE TRIGGER "movimientos_sin_vaciar" BEFORE TRUNCATE ON "movimientos" FOR EACH STATEMENT EXECUTE FUNCTION "public"."movimiento_protegido"();`)

  // Lo mínimo para empezar: las tres empresas y categorías que luego se cambian desde el panel
  await db.execute(sql`
  INSERT INTO "empresas" ("name", "brand", "active") VALUES
    ('Kormos Furniture Design', 'kormos', true),
    ('Arpad Studio', 'arpad', true),
    ('Aracena Studio', 'aracena', true);
  INSERT INTO "categorias_finanzas" ("name", "type", "active") VALUES
    ('Materiales', 'gasto', true),
    ('Transporte', 'gasto', true),
    ('Fabricación', 'gasto', true),
    ('Instalación', 'gasto', true),
    ('Planos eléctricos y sanitarios', 'gasto', true),
    ('Profesionales externos', 'gasto', true),
    ('Estudios de suelo', 'gasto', true),
    ('Herramientas y equipos', 'gasto', true),
    ('Oficina y programas', 'gasto', true),
    ('Publicidad', 'gasto', true),
    ('Comisiones bancarias', 'gasto', true),
    ('Otros gastos', 'gasto', true),
    ('Anticipo', 'ingreso', true),
    ('Abono', 'ingreso', true),
    ('Pago final', 'ingreso', true),
    ('Otros ingresos', 'ingreso', true);`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "movimientos_splits" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "movimientos" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "movimientos_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "proyectos_clientes" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "clientes" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "proveedores" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cuentas" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "categorias_finanzas" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "empresas" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "libro" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "movimientos_splits" CASCADE;
  DROP TABLE "movimientos" CASCADE;
  DROP TABLE "movimientos_rels" CASCADE;
  DROP TABLE "proyectos_clientes" CASCADE;
  DROP TABLE "clientes" CASCADE;
  DROP TABLE "proveedores" CASCADE;
  DROP TABLE "cuentas" CASCADE;
  DROP TABLE "categorias_finanzas" CASCADE;
  DROP TABLE "empresas" CASCADE;
  DROP TABLE "libro" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_movimientos_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_proyectos_clientes_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_clientes_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_proveedores_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_cuentas_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_categorias_finanzas_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_empresas_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_libro_fk";
  
  DROP INDEX "payload_locked_documents_rels_movimientos_id_idx";
  DROP INDEX "payload_locked_documents_rels_proyectos_clientes_id_idx";
  DROP INDEX "payload_locked_documents_rels_clientes_id_idx";
  DROP INDEX "payload_locked_documents_rels_proveedores_id_idx";
  DROP INDEX "payload_locked_documents_rels_cuentas_id_idx";
  DROP INDEX "payload_locked_documents_rels_categorias_finanzas_id_idx";
  DROP INDEX "payload_locked_documents_rels_empresas_id_idx";
  DROP INDEX "payload_locked_documents_rels_libro_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "movimientos_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "proyectos_clientes_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "clientes_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "proveedores_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "cuentas_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "categorias_finanzas_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "empresas_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "libro_id";
  DROP TYPE "public"."enum_movimientos_kind";
  DROP TYPE "public"."enum_movimientos_currency";
  DROP TYPE "public"."enum_movimientos_method";
  DROP TYPE "public"."enum_movimientos_state";
  DROP TYPE "public"."enum_proyectos_clientes_status";
  DROP TYPE "public"."enum_cuentas_type";
  DROP TYPE "public"."enum_cuentas_currency";
  DROP TYPE "public"."enum_categorias_finanzas_type";
  DROP TYPE "public"."enum_empresas_brand";
  DROP TYPE "public"."enum_libro_kind";
  DROP TYPE "public"."enum_libro_book";
  DROP FUNCTION "public"."libro_inmutable"();
  DROP FUNCTION "public"."movimiento_protegido"();`)
}
