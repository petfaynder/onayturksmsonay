import { getSystemSetting } from "@/lib/settings";
import { getConfiguredPaymentMethods } from "@/lib/payment-service";
import BalanceClient from "./BalanceClient";

export const dynamic = "force-dynamic";

export default async function BalancePage() {
  const [minDepositSetting, availableMethods] = await Promise.all([
    getSystemSetting("MIN_DEPOSIT_LIMIT", "10"),
    getConfiguredPaymentMethods(),
  ]);
  const minDeposit = parseFloat(minDepositSetting) || 10;

  return <BalanceClient minDeposit={minDeposit} availableMethods={availableMethods} />;
}
