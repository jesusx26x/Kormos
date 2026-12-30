import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "limites" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar NOT NULL,
  	"count" numeric NOT NULL,
  	"expires_at" timestamp(3) with time zone NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "limites_id" integer;
  CREATE UNIQUE INDEX "limites_key_idx" ON "limites" USING btree ("key");
  CREATE INDEX "limites_expires_at_idx" ON "limites" USING btree ("expires_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_limites_fk" FOREIGN KEY ("limites_id") REFERENCES "public"."limites"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_limites_id_idx" ON "payload_locked_documents_rels" USING btree ("limites_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "limites" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "limites" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_limites_fk";
  
  DROP INDEX "payload_locked_documents_rels_limites_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "limites_id";`)
}
