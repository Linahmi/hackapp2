CREATE TYPE "public"."approval_decision" AS ENUM('PENDING', 'APPROVED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."selection_status" AS ENUM('PENDING_APPROVAL', 'APPROVED', 'REJECTED');--> statement-breakpoint
ALTER TYPE "public"."quotation_status" ADD VALUE 'NOT_SELECTED' BEFORE 'REJECTED';--> statement-breakpoint
ALTER TYPE "public"."request_status" ADD VALUE 'RFQ_SENT' BEFORE 'COMPLETED';--> statement-breakpoint
ALTER TYPE "public"."request_status" ADD VALUE 'QUOTES_RECEIVED' BEFORE 'COMPLETED';--> statement-breakpoint
ALTER TYPE "public"."request_status" ADD VALUE 'UNDER_REVIEW' BEFORE 'COMPLETED';--> statement-breakpoint
ALTER TYPE "public"."request_status" ADD VALUE 'SUPPLIER_SELECTED' BEFORE 'COMPLETED';--> statement-breakpoint
ALTER TYPE "public"."request_status" ADD VALUE 'APPROVED' BEFORE 'COMPLETED';--> statement-breakpoint
CREATE TABLE "approval" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"selection_id" uuid NOT NULL,
	"approver_id" text NOT NULL,
	"decision" "approval_decision" DEFAULT 'PENDING' NOT NULL,
	"comment" text,
	"decided_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "approver" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"approver_user_id" text NOT NULL,
	"threshold_amount" numeric(12, 2),
	"threshold_currency" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "company_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"company_name" text,
	"sender_name" text,
	"sender_role" text,
	"sender_email" text,
	"logo_url" text,
	"signature" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "company_settings_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "notification" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"read_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_selection" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"quotation_id" uuid NOT NULL,
	"selected_by" text NOT NULL,
	"justification" text NOT NULL,
	"selected_at" timestamp DEFAULT now() NOT NULL,
	"status" "selection_status" DEFAULT 'PENDING_APPROVAL' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "approval" ADD CONSTRAINT "approval_selection_id_supplier_selection_id_fk" FOREIGN KEY ("selection_id") REFERENCES "public"."supplier_selection"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approval" ADD CONSTRAINT "approval_approver_id_user_id_fk" FOREIGN KEY ("approver_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approver" ADD CONSTRAINT "approver_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approver" ADD CONSTRAINT "approver_approver_user_id_user_id_fk" FOREIGN KEY ("approver_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_settings" ADD CONSTRAINT "company_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_selection" ADD CONSTRAINT "supplier_selection_request_id_procurement_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."procurement_request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_selection" ADD CONSTRAINT "supplier_selection_quotation_id_quotation_id_fk" FOREIGN KEY ("quotation_id") REFERENCES "public"."quotation"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_selection" ADD CONSTRAINT "supplier_selection_selected_by_user_id_fk" FOREIGN KEY ("selected_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "approval_selection_id_idx" ON "approval" USING btree ("selection_id");--> statement-breakpoint
CREATE INDEX "approval_approver_id_idx" ON "approval" USING btree ("approver_id");--> statement-breakpoint
CREATE INDEX "approval_decision_idx" ON "approval" USING btree ("decision");--> statement-breakpoint
CREATE INDEX "approver_owner_id_idx" ON "approver" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "approver_approver_user_id_idx" ON "approver" USING btree ("approver_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "approver_owner_approver_unique_idx" ON "approver" USING btree ("owner_id","approver_user_id");--> statement-breakpoint
CREATE INDEX "notification_user_id_idx" ON "notification" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "notification_read_at_idx" ON "notification" USING btree ("read_at");--> statement-breakpoint
CREATE INDEX "notification_created_at_idx" ON "notification" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "supplier_selection_request_id_idx" ON "supplier_selection" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "supplier_selection_quotation_id_idx" ON "supplier_selection" USING btree ("quotation_id");--> statement-breakpoint
CREATE INDEX "supplier_selection_status_idx" ON "supplier_selection" USING btree ("status");