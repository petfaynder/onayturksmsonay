import { NextRequest, NextResponse } from "next/server";
import {
  runDailySeoShift,
  runMonthlySeoShift,
  runWeeklySeoGeoShift,
} from "@/lib/seo/seo-autopilot-engine";
import { runAutonomousSeoSentinel } from "@/lib/seo/seo-autonomous-agent";

export const dynamic = "force-dynamic";

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET || process.env.NEXTAUTH_SECRET || "";
  if (!secret) return false;
  const authHeader = req.headers.get("authorization") || "";
  const querySecret = req.nextUrl.searchParams.get("secret") || "";
  return authHeader === `Bearer ${secret}` || querySecret === secret;
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const task = req.nextUrl.searchParams.get("task") || "seo_daily";
  try {
    if (task === "seo_sentinel") {
      const result = await runAutonomousSeoSentinel();
      return NextResponse.json({ ok: true, task, result });
    }
    if (task === "seo_weekly") {
      const result = await runWeeklySeoGeoShift();
      return NextResponse.json({ ok: true, task, result });
    }
    if (task === "seo_monthly") {
      const result = await runMonthlySeoShift();
      return NextResponse.json({ ok: true, task, result });
    }
    const result = await runDailySeoShift();
    return NextResponse.json({ ok: true, task: "seo_daily", result });
  } catch (err) {
    return NextResponse.json(
      { ok: false, task, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

export const POST = GET;
