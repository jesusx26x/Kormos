import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_usuarios_role" AS ENUM('direccion', 'administracion', 'personal', 'sitio');
  CREATE TYPE "public"."enum_bitacora_action" AS ENUM('entrada', 'crear', 'modificar', 'borrar', 'aprobar', 'anular', 'clave', 'dos-pasos');
  CREATE TABLE "documentos" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"original_name" varchar,
  	"owner_id" integer,
  	"sha256" varchar,
  	"prefix" varchar DEFAULT '',
  	"_objectkey" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"url" varchar,
  	"thumbnail_u_r_l" varchar,
  	"filename" varchar,
  	"mime_type" varchar,
  	"filesize" numeric,
  	"width" numeric,
  	"height" numeric
  );
  
  CREATE TABLE "bitacora" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"action" "enum_bitacora_action" NOT NULL,
  	"user_email" varchar NOT NULL,
  	"doc_title" varchar,
  	"summary" varchar,
  	"user_id" numeric,
  	"collection_slug" varchar NOT NULL,
  	"doc_id" varchar NOT NULL,
  	"changes" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "respaldos" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"size" numeric,
  	"files" numeric,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "intentos_codigo" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"user_id" numeric NOT NULL,
  	"used" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "usuarios" ADD COLUMN "role" "enum_usuarios_role" DEFAULT 'personal' NOT NULL;
  ALTER TABLE "usuarios" ADD COLUMN "two_step_enabled" boolean DEFAULT false;
  ALTER TABLE "usuarios" ADD COLUMN "two_step_secret" varchar;
  ALTER TABLE "usuarios" ADD COLUMN "two_step_pending" varchar;
  ALTER TABLE "usuarios" ADD COLUMN "two_step_recovery" jsonb;
  ALTER TABLE "usuarios" ADD COLUMN "two_step_last_step" numeric;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "documentos_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "bitacora_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "respaldos_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "intentos_codigo_id" integer;
  ALTER TABLE "documentos" ADD CONSTRAINT "documentos_owner_id_usuarios_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "documentos_owner_idx" ON "documentos" USING btree ("owner_id");
  CREATE INDEX "documentos_sha256_idx" ON "documentos" USING btree ("sha256");
  CREATE INDEX "documentos_updated_at_idx" ON "documentos" USING btree ("updated_at");
  CREATE INDEX "documentos_created_at_idx" ON "documentos" USING btree ("created_at");
  CREATE UNIQUE INDEX "documentos_filename_idx" ON "documentos" USING btree ("filename");
  CREATE INDEX "bitacora_action_idx" ON "bitacora" USING btree ("action");
  CREATE INDEX "bitacora_user_email_idx" ON "bitacora" USING btree ("user_email");
  CREATE INDEX "bitacora_user_id_idx" ON "bitacora" USING btree ("user_id");
  CREATE INDEX "bitacora_collection_slug_idx" ON "bitacora" USING btree ("collection_slug");
  CREATE INDEX "bitacora_doc_id_idx" ON "bitacora" USING btree ("doc_id");
  CREATE INDEX "bitacora_updated_at_idx" ON "bitacora" USING btree ("updated_at");
  CREATE INDEX "bitacora_created_at_idx" ON "bitacora" USING btree ("created_at");
  CREATE INDEX "respaldos_updated_at_idx" ON "respaldos" USING btree ("updated_at");
  CREATE INDEX "respaldos_created_at_idx" ON "respaldos" USING btree ("created_at");
  CREATE INDEX "intentos_codigo_user_id_idx" ON "intentos_codigo" USING btree ("user_id");
  CREATE UNIQUE INDEX "intentos_codigo_used_idx" ON "intentos_codigo" USING btree ("used");
  CREATE INDEX "intentos_codigo_updated_at_idx" ON "intentos_codigo" USING btree ("updated_at");
  CREATE INDEX "intentos_codigo_created_at_idx" ON "intentos_codigo" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_documentos_fk" FOREIGN KEY ("documentos_id") REFERENCES "public"."documentos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_bitacora_fk" FOREIGN KEY ("bitacora_id") REFERENCES "public"."bitacora"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_respaldos_fk" FOREIGN KEY ("respaldos_id") REFERENCES "public"."respaldos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_intentos_codigo_fk" FOREIGN KEY ("intentos_codigo_id") REFERENCES "public"."intentos_codigo"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "usuarios_role_idx" ON "usuarios" USING btree ("role");
  CREATE INDEX "payload_locked_documents_rels_documentos_id_idx" ON "payload_locked_documents_rels" USING btree ("documentos_id");
  CREATE INDEX "payload_locked_documents_rels_bitacora_id_idx" ON "payload_locked_documents_rels" USING btree ("bitacora_id");
  CREATE INDEX "payload_locked_documents_rels_respaldos_id_idx" ON "payload_locked_documents_rels" USING btree ("respaldos_id");
  CREATE INDEX "payload_locked_documents_rels_intentos_codigo_id_idx" ON "payload_locked_documents_rels" USING btree ("intentos_codigo_id");`)

  // Hasta hoy todos los usuarios del panel lo podían todo: conservan ese acceso
  // como Dirección y desde ahí se le baja a quien corresponda. Los nuevos nacen
  // con el rol que menos puede.
  await db.execute(sql`UPDATE "usuarios" SET "role" = 'direccion';`)

  // La bitácora solo crece. Lo impide la base misma, no solo el panel.
  await db.execute(sql`
  CREATE FUNCTION "public"."bitacora_inmutable"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    RAISE EXCEPTION 'La bitácora no se puede modificar ni borrar.';
  END;
  $$;
  CREATE TRIGGER "bitacora_sin_cambios" BEFORE UPDATE OR DELETE ON "bitacora" FOR EACH ROW EXECUTE FUNCTION "public"."bitacora_inmutable"();
  CREATE TRIGGER "bitacora_sin_vaciar" BEFORE TRUNCATE ON "bitacora" FOR EACH STATEMENT EXECUTE FUNCTION "public"."bitacora_inmutable"();`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "documentos" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "bitacora" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "respaldos" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "intentos_codigo" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "documentos" CASCADE;
  DROP TABLE "bitacora" CASCADE;
  DROP TABLE "respaldos" CASCADE;
  DROP TABLE "intentos_codigo" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_documentos_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_bitacora_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_respaldos_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_intentos_codigo_fk";
  
  DROP INDEX "usuarios_role_idx";
  DROP INDEX "payload_locked_documents_rels_documentos_id_idx";
  DROP INDEX "payload_locked_documents_rels_bitacora_id_idx";
  DROP INDEX "payload_locked_documents_rels_respaldos_id_idx";
  DROP INDEX "payload_locked_documents_rels_intentos_codigo_id_idx";
  ALTER TABLE "usuarios" DROP COLUMN "role";
  ALTER TABLE "usuarios" DROP COLUMN "two_step_enabled";
  ALTER TABLE "usuarios" DROP COLUMN "two_step_secret";
  ALTER TABLE "usuarios" DROP COLUMN "two_step_pending";
  ALTER TABLE "usuarios" DROP COLUMN "two_step_recovery";
  ALTER TABLE "usuarios" DROP COLUMN "two_step_last_step";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "documentos_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "bitacora_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "respaldos_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "intentos_codigo_id";
  DROP TYPE "public"."enum_usuarios_role";
  DROP TYPE "public"."enum_bitacora_action";
  DROP FUNCTION "public"."bitacora_inmutable"();`)
}
