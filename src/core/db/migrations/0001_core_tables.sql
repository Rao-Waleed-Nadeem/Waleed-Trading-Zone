CREATE TYPE "public"."asset_class" AS ENUM('forex', 'metal', 'index', 'energy', 'crypto', 'stock', 'etf', 'commodity');--> statement-breakpoint
CREATE TYPE "public"."instrument_source" AS ENUM('seed', 'yahoo', 'binance', 'twelvedata', 'manual');--> statement-breakpoint
CREATE TYPE "public"."balance_event_reason" AS ENUM('deposit', 'withdrawal', 'trade', 'adjustment');--> statement-breakpoint
CREATE TYPE "public"."risk_mode" AS ENUM('percent', 'amount');--> statement-breakpoint
CREATE TABLE "accounts_oauth" (
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"provider" text NOT NULL,
	"provider_account_id" text NOT NULL,
	"refresh_token" text,
	"access_token" text,
	"expires_at" integer,
	"token_type" text,
	"scope" text,
	"id_token" text,
	"session_state" text,
	CONSTRAINT "accounts_oauth_provider_provider_account_id_pk" PRIMARY KEY("provider","provider_account_id")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"session_token" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text,
	"email" text NOT NULL,
	"email_verified" timestamp with time zone,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification_tokens" (
	"identifier" text NOT NULL,
	"token" text NOT NULL,
	"expires" timestamp with time zone NOT NULL,
	CONSTRAINT "verification_tokens_identifier_token_pk" PRIMARY KEY("identifier","token")
);
--> statement-breakpoint
CREATE TABLE "broker_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"name" text NOT NULL,
	"notes" text,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "instrument_overrides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"broker_profile_id" uuid NOT NULL,
	"instrument_id" uuid NOT NULL,
	"contract_size" numeric(20, 8),
	"pip_size" numeric(20, 8),
	"digits" integer,
	"volume_min" numeric(18, 8),
	"volume_step" numeric(18, 8),
	"volume_max" numeric(18, 8),
	"leverage_cap" integer,
	"symbol_alias" text,
	"verified" boolean DEFAULT false NOT NULL,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "instruments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"symbol" text NOT NULL,
	"name" text NOT NULL,
	"asset_class" "asset_class" NOT NULL,
	"base_ccy" text,
	"quote_ccy" text NOT NULL,
	"contract_size" numeric(20, 8) NOT NULL,
	"pip_size" numeric(20, 8) NOT NULL,
	"digits" integer NOT NULL,
	"volume_min" numeric(18, 8) NOT NULL,
	"volume_step" numeric(18, 8) NOT NULL,
	"volume_max" numeric(18, 8) NOT NULL,
	"leverage_cap" integer,
	"yahoo_symbol" text,
	"binance_symbol" text,
	"source" "instrument_source" DEFAULT 'seed' NOT NULL,
	"verified" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "balance_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trading_account_id" uuid NOT NULL,
	"delta" numeric(18, 2) NOT NULL,
	"balance_after" numeric(18, 2) NOT NULL,
	"reason" "balance_event_reason" NOT NULL,
	"trade_id" uuid,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trading_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"currency" char(3) NOT NULL,
	"balance" numeric(18, 2) NOT NULL,
	"leverage" integer NOT NULL,
	"default_risk_mode" "risk_mode" DEFAULT 'percent' NOT NULL,
	"default_risk_value" numeric(18, 4) NOT NULL,
	"broker_profile_id" uuid,
	"is_default" boolean DEFAULT false NOT NULL,
	"archived_at" timestamp with time zone,
	"client_updated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "accounts_oauth" ADD CONSTRAINT "accounts_oauth_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broker_profiles" ADD CONSTRAINT "broker_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instrument_overrides" ADD CONSTRAINT "instrument_overrides_broker_profile_id_broker_profiles_id_fk" FOREIGN KEY ("broker_profile_id") REFERENCES "public"."broker_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instrument_overrides" ADD CONSTRAINT "instrument_overrides_instrument_id_instruments_id_fk" FOREIGN KEY ("instrument_id") REFERENCES "public"."instruments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruments" ADD CONSTRAINT "instruments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "balance_events" ADD CONSTRAINT "balance_events_trading_account_id_trading_accounts_id_fk" FOREIGN KEY ("trading_account_id") REFERENCES "public"."trading_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trading_accounts" ADD CONSTRAINT "trading_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trading_accounts" ADD CONSTRAINT "trading_accounts_broker_profile_id_broker_profiles_id_fk" FOREIGN KEY ("broker_profile_id") REFERENCES "public"."broker_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "instrument_overrides_profile_instrument_uidx" ON "instrument_overrides" USING btree ("broker_profile_id","instrument_id");--> statement-breakpoint
CREATE UNIQUE INDEX "instruments_global_symbol_uidx" ON "instruments" USING btree ("symbol") WHERE "instruments"."created_by" IS NULL AND "instruments"."deleted_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "instruments_user_symbol_uidx" ON "instruments" USING btree ("created_by",lower("symbol")) WHERE "instruments"."created_by" IS NOT NULL AND "instruments"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "instruments_symbol_lower_idx" ON "instruments" USING btree (lower("symbol"));--> statement-breakpoint
CREATE INDEX "instruments_name_trgm_idx" ON "instruments" USING gin ("name" gin_trgm_ops);