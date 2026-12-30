import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "celulares" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"user_id" numeric NOT NULL,
  	"key" varchar NOT NULL,
  	"label" varchar NOT NULL,
  	"subscription" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "entradas_pendientes" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"user_id" numeric NOT NULL,
  	"wait_hash" varchar NOT NULL,
  	"approve_hash" varchar NOT NULL,
  	"number" varchar NOT NULL,
  	"status" varchar NOT NULL,
  	"from" varchar NOT NULL,
  	"expires_at" timestamp(3) with time zone NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "celulares_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "entradas_pendientes_id" integer;
  CREATE INDEX "celulares_user_id_idx" ON "celulares" USING btree ("user_id");
  CREATE UNIQUE INDEX "celulares_key_idx" ON "celulares" USING btree ("key");
  CREATE INDEX "celulares_updated_at_idx" ON "celulares" USING btree ("updated_at");
  CREATE INDEX "celulares_created_at_idx" ON "celulares" USING btree ("created_at");
  CREATE UNIQUE INDEX "entradas_pendientes_wait_hash_idx" ON "entradas_pendientes" USING btree ("wait_hash");
  CREATE UNIQUE INDEX "entradas_pendientes_approve_hash_idx" ON "entradas_pendientes" USING btree ("approve_hash");
  CREATE INDEX "entradas_pendientes_expires_at_idx" ON "entradas_pendientes" USING btree ("expires_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_celulares_fk" FOREIGN KEY ("celulares_id") REFERENCES "public"."celulares"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_entradas_pendientes_fk" FOREIGN KEY ("entradas_pendientes_id") REFERENCES "public"."entradas_pendientes"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_celulares_id_idx" ON "payload_locked_documents_rels" USING btree ("celulares_id");
  CREATE INDEX "payload_locked_documents_rels_entradas_pendientes_id_idx" ON "payload_locked_documents_rels" USING btree ("entradas_pendientes_id");`)

  // La descarga de la Ottoman Bruma apuntaba a un archivo que ya no existe. Se le pone el
  // mismo modelo, que sigue en el almacén. Si alguien ya puso otro, no se toca.
  await db.execute(sql`
  UPDATE "productos" SET "file_skp_id" = good."id"
  FROM "archivos" good
  WHERE "productos"."slug" = 'ottoman-bruma'
    AND good."filename" = 'PAR+stool.skp' AND good."_objectkey" IS NOT NULL
    AND ("productos"."file_skp_id" IS NULL
      OR "productos"."file_skp_id" IN (SELECT "id" FROM "archivos" WHERE "filename" = 'PAR+stool-1.skp' AND "_objectkey" IS NULL));`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "celulares" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "entradas_pendientes" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "celulares" CASCADE;
  DROP TABLE "entradas_pendientes" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_celulares_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_entradas_pendientes_fk";
  
  DROP INDEX "payload_locked_documents_rels_celulares_id_idx";
  DROP INDEX "payload_locked_documents_rels_entradas_pendientes_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "celulares_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "entradas_pendientes_id";`)
}
