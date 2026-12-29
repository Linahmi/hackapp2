CREATE TABLE "ai_run" (
	"id" uuid PRIMARY KEY NOT NULL,
	"task" text NOT NULL,
	"user_id" text,
	"request_id" uuid,
	"quotation_id" uuid,
	"input_hash" text NOT NULL,
	"prompt_version" text NOT NULL,
	"model" text,
	"attempts" jsonb NOT NULL,
	"input_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	"latency_ms" integer NOT NULL,
	"checks" jsonb NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_run" ADD CONSTRAINT "ai_run_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_run" ADD CONSTRAINT "ai_run_request_id_procurement_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."procurement_request"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_run" ADD CONSTRAINT "ai_run_quotation_id_quotation_id_fk" FOREIGN KEY ("quotation_id") REFERENCES "public"."quotation"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_run_quotation_id_idx" ON "ai_run" USING btree ("quotation_id");--> statement-breakpoint
CREATE INDEX "ai_run_input_hash_idx" ON "ai_run" USING btree ("input_hash");--> statement-breakpoint
CREATE INDEX "ai_run_created_at_idx" ON "ai_run" USING btree ("created_at");