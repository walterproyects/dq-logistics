ALTER TABLE "orders" ALTER COLUMN "cliente" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "fecha_filtro" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "estado_actual" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "intentos_entrega" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "observaciones" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
CREATE INDEX "orders_observaciones_idx" ON "orders" USING gin ("observaciones");