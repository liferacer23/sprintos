import { PrismaClient } from '@prisma/client';
const globalDB = globalThis as unknown as { sprintosDB?: PrismaClient };
export const db = globalDB.sprintosDB ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalDB.sprintosDB = db;
