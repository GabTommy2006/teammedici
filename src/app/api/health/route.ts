import { connection } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  await connection();

  if (!process.env.DATABASE_URL) {
    return Response.json(
      {
        status: "error",
        database: "unconfigured",
        message: "Set DATABASE_URL to connect to PostgreSQL.",
      },
      { status: 503 }
    );
  }

  try {
    await prisma.$queryRaw`SELECT 1`;
    return Response.json({ status: "ok", database: "connected" });
  } catch (error) {
    console.error("Database health check failed:", error);
    return Response.json(
      { status: "error", database: "disconnected" },
      { status: 500 }
    );
  }
}
