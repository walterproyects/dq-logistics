import { relations } from "drizzle-orm";
import { importBatches } from "./import-batches";
import { roles } from "./roles";
import { users } from "./users";

export const rolesRelations = relations(roles, ({ many }) => ({
    users: many(users),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
    role: one(roles, {
        fields: [users.roleId],
        references: [roles.id],
    }),
    importBatches: many(importBatches),
}));

export const importBatchesRelations = relations(importBatches, ({ one }) => ({
    user: one(users, {
        fields: [importBatches.userId],
        references: [users.id],
    }),
}));
