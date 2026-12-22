CREATE TYPE "public"."notification_scope_type" AS ENUM('user', 'event', 'organization');--> statement-breakpoint
CREATE TYPE "public"."notification_type" AS ENUM('invitation.received', 'invitation.responded', 'workflow.approval_assigned', 'workflow.step_completed', 'workflow.rejected', 'workflow.approved');--> statement-breakpoint
CREATE TABLE "notification" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "notification_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"type" "notification_type" NOT NULL,
	"data" jsonb NOT NULL,
	"scope_type" "notification_scope_type" NOT NULL,
	"scope_id" bigint NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_user_state" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "notification_user_state_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"notification_id" bigint NOT NULL,
	"user_id" bigint NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notification_user_state" ADD CONSTRAINT "notification_user_state_notification_id_notification_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notification"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_user_state" ADD CONSTRAINT "notification_user_state_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notification_scope_type_scope_id_index" ON "notification" USING btree ("scope_type","scope_id");--> statement-breakpoint
CREATE INDEX "notification_type_scope_type_scope_id_index" ON "notification" USING btree ("type","scope_type","scope_id");--> statement-breakpoint
CREATE UNIQUE INDEX "notification_user_state_notification_id_user_id_index" ON "notification_user_state" USING btree ("notification_id","user_id");--> statement-breakpoint
CREATE INDEX "notification_user_state_user_id_read_at_index" ON "notification_user_state" USING btree ("user_id","read_at");
