CREATE TABLE "audit_seal" (
	"event_id" uuid PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"position" integer NOT NULL,
	"seal" text
);
--> statement-breakpoint
CREATE TABLE "rate_limit" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer NOT NULL,
	"resets_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "audit_seal_scope_position_unique_idx" ON "audit_seal" USING btree ("scope","position");