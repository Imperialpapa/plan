CREATE TABLE "locked_copies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"version" integer NOT NULL,
	"protected_key" text NOT NULL,
	"data" text NOT NULL,
	"recovery_hash" text,
	"recovery" jsonb,
	"locked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "locked_copies_recovery_hash_unique" UNIQUE("recovery_hash")
);
--> statement-breakpoint
ALTER TABLE "vaults" ADD COLUMN "recovery_hash" text;--> statement-breakpoint
ALTER TABLE "vaults" ADD COLUMN "recovery" jsonb;--> statement-breakpoint
ALTER TABLE "vaults" ADD COLUMN "first_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "locked_copies" ADD CONSTRAINT "locked_copies_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "locked_copies_user_idx" ON "locked_copies" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "vaults" ADD CONSTRAINT "vaults_recovery_hash_unique" UNIQUE("recovery_hash");