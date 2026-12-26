import prisma from "@/lib/db";
import { getSystemSetting } from "@/lib/settings";

const TIER_RANK: Record<string, number> = {
  BRONZE: 0,
  SILVER: 1,
  GOLD: 2,
  PLATINUM: 3,
};

export async function updateUserTierAndSpend(userId: string, orderPrice: number) {
  try {
    if (!Number.isFinite(orderPrice) || orderPrice <= 0) return;

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { monthlySpend: { increment: +orderPrice.toFixed(2) } },
      select: { id: true, role: true, monthlySpend: true, tierLevel: true },
    });

    if (updated.role === "ADMIN" || updated.role === "RESELLER") {
      return;
    }

    const [silverLimitSetting, goldLimitSetting, platinumLimitSetting] = await Promise.all([
      getSystemSetting("TIER_SILVER_SPEND", "1000"),
      getSystemSetting("TIER_GOLD_SPEND", "5000"),
      getSystemSetting("TIER_PLATINUM_SPEND", "15000"),
    ]);

    const silverLimit = parseFloat(silverLimitSetting) || 1000;
    const goldLimit = parseFloat(goldLimitSetting) || 5000;
    const platinumLimit = parseFloat(platinumLimitSetting) || 15000;

    let earnedTier = "BRONZE";
    if (updated.monthlySpend >= platinumLimit) {
      earnedTier = "PLATINUM";
    } else if (updated.monthlySpend >= goldLimit) {
      earnedTier = "GOLD";
    } else if (updated.monthlySpend >= silverLimit) {
      earnedTier = "SILVER";
    }

    const currentRank = TIER_RANK[(updated.tierLevel || "BRONZE").toUpperCase()] ?? 0;
    const earnedRank = TIER_RANK[earnedTier] ?? 0;

    // Only upgrade, never downgrade an admin-granted higher tier
    if (earnedRank > currentRank) {
      await prisma.user.update({
        where: { id: userId },
        data: { tierLevel: earnedTier },
      });
      console.log(
        `[Tier Upgrade] User ${userId} upgraded from ${updated.tierLevel} to ${earnedTier} (Spend: ${updated.monthlySpend.toFixed(2)} TL)`
      );
    }
  } catch (err) {
    console.error("Failed to update user tier and spend:", err);
  }
}
