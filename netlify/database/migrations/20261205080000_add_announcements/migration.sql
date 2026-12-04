CREATE TABLE "hub_announcements" (
  "scope" text NOT NULL,
  "id" text NOT NULL,
  "title" text NOT NULL,
  "content" text NOT NULL,
  "category" text DEFAULT 'General' NOT NULL,
  "author_id" text NOT NULL,
  "author_name" text NOT NULL,
  "pinned" boolean DEFAULT false NOT NULL,
  "archived" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "hub_announcements_pkey" PRIMARY KEY("scope", "id")
);
--> statement-breakpoint
CREATE INDEX "hub_announcements_scope_at" ON "hub_announcements" USING btree ("scope", "created_at");
