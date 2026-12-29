import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "legal" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"responsible" varchar,
  	"address" varchar,
  	"email" varchar,
  	"analytics_id" varchar,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "_legal_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version_responsible" varchar,
  	"version_address" varchar,
  	"version_email" varchar,
  	"version_analytics_id" varchar,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "suscriptores" ADD COLUMN "accepted_at" timestamp(3) with time zone;
  ALTER TABLE "suscriptores" ADD COLUMN "accepted_version" varchar;
  ALTER TABLE "suscriptores" ADD COLUMN "accepted_promo_terms" boolean DEFAULT false;
  ALTER TABLE "fotos" ADD COLUMN "credit" varchar;
  CREATE INDEX "_legal_v_created_at_idx" ON "_legal_v" USING btree ("created_at");
  CREATE INDEX "_legal_v_updated_at_idx" ON "_legal_v" USING btree ("updated_at");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "legal" CASCADE;
  DROP TABLE "_legal_v" CASCADE;
  ALTER TABLE "suscriptores" DROP COLUMN "accepted_at";
  ALTER TABLE "suscriptores" DROP COLUMN "accepted_version";
  ALTER TABLE "suscriptores" DROP COLUMN "accepted_promo_terms";
  ALTER TABLE "fotos" DROP COLUMN "credit";`)
}
