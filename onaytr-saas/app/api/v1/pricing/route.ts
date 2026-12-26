import { NextResponse } from "next/server";
import { authenticateApiRequest } from "@/lib/apiAuth";
import { ECCEngine } from "@/lib/ecc";

export const dynamic = "force-dynamic";

interface OperatorEntry {
  provider: string;
  operator: string;
  count: number;
  priceTry: number;
}

export async function GET(req: Request) {
  const user = await authenticateApiRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const service = searchParams.get("service")?.trim().toLowerCase();
  const country = searchParams.get("country")?.trim().toLowerCase();

  try {
    const internalBase = `http://127.0.0.1:${process.env.PORT || "3000"}`;
    const pricingRes = await fetch(`${internalBase}/api/pricing`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });

    if (!pricingRes.ok) {
      throw new Error(`Failed to fetch pricing data: ${pricingRes.status}`);
    }

    const pricingData = await pricingRes.json();
    const detailed = pricingData.detailedPricing || {};

    // Internal loopback /api/pricing runs as unauthenticated BRONZE (0% discount);
    // apply the authenticated API user's exact tier/reseller discount from ECCEngine.
    const discountPercent = await ECCEngine.getTierDiscount(user.role, user.tierLevel);
    const discountFactor = Math.max(0.1, 1 - discountPercent / 100);

    const adjustPrice = (price: number) =>
      discountPercent > 0 ? Number((price * discountFactor).toFixed(2)) : Number(price.toFixed(2));

    const extractOperatorLines = (cell: any): OperatorEntry[] => {
      if (!cell) return [];
      if (Array.isArray(cell)) {
        return cell.map((l: any) => ({
          provider: l.provider,
          operator: l.operator,
          count: l.count,
          priceTry: adjustPrice(Number(l.priceTry) || 0),
        }));
      }
      if (cell.operators && typeof cell.operators === "object") {
        return Object.values(cell.operators)
          .map((op: any) => ({
            provider: op.provider,
            operator: op.operator,
            count: op.count,
            priceTry: adjustPrice(Number(op.priceTry) || 0),
          }))
          .sort((a, b) => a.priceTry - b.priceTry);
      }
      return [];
    };

    if (service && country) {
      const lines = extractOperatorLines(detailed[country]?.[service]);
      return NextResponse.json({
        success: true,
        service,
        country,
        tierLevel: user.tierLevel,
        discountPercent,
        pricing: lines,
      });
    }

    if (service) {
      const filtered: Record<string, OperatorEntry[]> = {};
      for (const [c, servicesMap] of Object.entries(detailed)) {
        const lines = extractOperatorLines((servicesMap as any)?.[service]);
        if (lines.length > 0) {
          filtered[c] = lines;
        }
      }
      return NextResponse.json({
        success: true,
        service,
        tierLevel: user.tierLevel,
        discountPercent,
        pricing: filtered,
      });
    }

    if (country) {
      const servicesMap = detailed[country] || {};
      const filtered: Record<string, OperatorEntry[]> = {};
      for (const [s, cell] of Object.entries(servicesMap)) {
        const lines = extractOperatorLines(cell);
        if (lines.length > 0) {
          filtered[s] = lines;
        }
      }
      return NextResponse.json({
        success: true,
        country,
        tierLevel: user.tierLevel,
        discountPercent,
        pricing: filtered,
      });
    }

    const countries = (pricingData.countries || []).map((c: any) => ({
      ...c,
      minPrice: adjustPrice(Number(c.minPrice) || 0),
      maxPrice: adjustPrice(Number(c.maxPrice) || 0),
    }));
    const apps = (pricingData.apps || []).map((a: any) => ({
      ...a,
      minPrice: adjustPrice(Number(a.minPrice) || 0),
    }));

    return NextResponse.json({
      success: true,
      tierLevel: user.tierLevel,
      discountPercent,
      countries,
      apps,
    });
  } catch (error: any) {
    console.error("v1/pricing API Error:", error.message);
    return NextResponse.json({ error: "Failed to retrieve pricing data" }, { status: 500 });
  }
}
