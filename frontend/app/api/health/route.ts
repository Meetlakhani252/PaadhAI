import { NextResponse } from "next/server";
import { withUserDb } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const environment =
    process.env.NEXT_PUBLIC_APP_ENV || process.env.NODE_ENV || "development";
  let dbStatus: "ok" | "error" = "ok";

  try {
    await withUserDb("", async (tx) => {
      await tx`SELECT 1`;
    });
  } catch (err) {
    console.error("Frontend health check DB probe failed:", err);
    dbStatus = "error";
  }

  const healthy = dbStatus === "ok";
  return NextResponse.json(
    {
      status: healthy ? "healthy" : "degraded",
      service: "paadhai-frontend",
      environment,
      checks: {
        database: dbStatus,
      },
    },
    {
      status: healthy ? 200 : 503,
      headers: {
        "Cache-Control": "private, no-store, no-cache, must-revalidate",
      },
    }
  );
}
