import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

config({ path: ".env.test" });

export default defineConfig({
  schema: "./src/shared/db/schema",
  out: "./src/shared/db/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
