CREATE TABLE "orders" (
	"id_paquete" bigint PRIMARY KEY NOT NULL,
	"cod_paquete" varchar(60),
	"cliente" varchar(120) NOT NULL,
	"fecha_filtro" date NOT NULL,
	"estado_actual" varchar(40) NOT NULL,
	"diferencia_dias" smallint,
	"intentos_entrega" smallint NOT NULL,
	"motivo_fallido1" varchar(60),
	"motivo_fallido2" varchar(60),
	"departamento" varchar(40),
	"provincia" varchar(60),
	"distrito" varchar(60),
	"tipo_ubigeo" varchar(15),
	"comprador" varchar(150),
	"telefono" text,
	"telefono_valido" boolean NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "orders_fecha_filtro_idx" ON "orders" USING btree ("fecha_filtro");