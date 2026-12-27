import { PrismaClient, Prisma } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
const root = globalThis as typeof globalThis & { database?: PrismaClient };
export const db = (root.database ??= new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 3000,
  }),
  log: [],
}));
export type Tx = Prisma.TransactionClient;
