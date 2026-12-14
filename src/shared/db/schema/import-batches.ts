import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, varchar } from "drizzle-orm/pg-core";
import { users } from "./users";

export const importBatches = pgTable(
    "import_batches",
    {
        id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
        fileName: varchar("file_name", { length: 255 }).notNull(),
        status: varchar("status", { length: 20 }).notNull().default("processing"),
        startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
        finishedAt: timestamp("finished_at", { withTimezone: true }),
        rowsRead: integer("rows_read").notNull().default(0),
        userId: integer("user_id")
            .notNull()
            .references(() => users.id),
        error: text("error"),
    },
    (table) => [
        index("import_batches_started_at_idx").on(table.startedAt),
        check("import_batches_status_check", sql`${table.status} in ('processing', 'completed', 'failed')`),
    ],
);
