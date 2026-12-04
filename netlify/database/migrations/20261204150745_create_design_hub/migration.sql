CREATE TABLE "hub_activity" (
	"id" text PRIMARY KEY,
	"scope" text NOT NULL,
	"actor" text NOT NULL,
	"name" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"action" text NOT NULL,
	"detail" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_assignments" (
	"scope" text,
	"id" text,
	"record" jsonb NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	CONSTRAINT "hub_assignments_pkey" PRIMARY KEY("scope","id")
);
--> statement-breakpoint
CREATE TABLE "hub_notifications" (
	"id" text PRIMARY KEY,
	"scope" text NOT NULL,
	"user_id" text NOT NULL,
	"assignment" text NOT NULL,
	"kind" text NOT NULL,
	"message" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"seen" boolean DEFAULT false NOT NULL,
	"pushed" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_sessions" (
	"id" text PRIMARY KEY,
	"scope" text NOT NULL,
	"user_id" text NOT NULL,
	"grant" text NOT NULL,
	"checked" timestamp with time zone NOT NULL,
	"expires" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_settings" (
	"scope" text PRIMARY KEY,
	"form" text DEFAULT '' NOT NULL,
	"boards" jsonb DEFAULT '[]' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_subscriptions" (
	"id" text PRIMARY KEY,
	"scope" text NOT NULL,
	"user_id" text NOT NULL,
	"subscription" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_uploads" (
	"id" text PRIMARY KEY,
	"scope" text NOT NULL,
	"sender" text NOT NULL,
	"assignment" text NOT NULL,
	"expires" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hub_users" (
	"scope" text,
	"id" text,
	"name" text NOT NULL,
	"avatar" text NOT NULL,
	"roles" jsonb DEFAULT '[]' NOT NULL,
	"member" boolean DEFAULT true NOT NULL,
	"permissions" jsonb,
	"preferences" jsonb DEFAULT '{}' NOT NULL,
	CONSTRAINT "hub_users_pkey" PRIMARY KEY("scope","id")
);
--> statement-breakpoint
CREATE INDEX "hub_activity_scope_at" ON "hub_activity" ("scope","at");--> statement-breakpoint
CREATE INDEX "hub_notifications_scope_user" ON "hub_notifications" ("scope","user_id","at");--> statement-breakpoint
CREATE INDEX "hub_sessions_expires" ON "hub_sessions" ("expires");--> statement-breakpoint
CREATE INDEX "hub_subscriptions_scope_user" ON "hub_subscriptions" ("scope","user_id");--> statement-breakpoint
CREATE INDEX "hub_uploads_expires" ON "hub_uploads" ("expires");