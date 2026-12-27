"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { RotateCcw, Loader2 } from 'lucide-react';
import { useToast } from '@/components/ToastProvider';

export default function AdminOrderRefundButton({
  orderId,
  sellPrice,
  status,
}: {
  orderId: string;
  sellPrice: number;
  status: string;
}) {
  const router = useRouter();
  const { showToast, showAlert, showConfirm } = useToast();
  const [loading, setLoading] = useState(false);

  if (status === 'CANCELLED' || status === 'REFUNDED') {
    return <span className="text-[11px] font-bold text-slate-400">—</span>;
  }

  const handleRefund = () => {
    showConfirm(
      'Sipariş İadesi',
      `Bu siparişi iptal/iade edip kullanıcı bakiyesine ${sellPrice.toFixed(2)} ₺ iade etmek istediğinize emin misiniz?`,
      async () => {
        setLoading(true);
        try {
          const res = await fetch('/api/admin/orders/refund', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId }),
          });
          const data = await res.json();
          if (!res.ok) {
            showAlert('İade Hatası', data.error || 'İade başarısız oldu.', 'error');
            return;
          }
          showToast(`${sellPrice.toFixed(2)} ₺ kullanıcı bakiyesine iade edildi.`, 'success');
          router.refresh();
        } catch {
          showAlert('Bağlantı Hatası', 'İade işlemi sırasında bağlantı hatası oluştu.', 'error');
        } finally {
          setLoading(false);
        }
      }
    );
  };

  return (
    <button
      type="button"
      onClick={handleRefund}
      disabled={loading}
      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 transition-colors disabled:opacity-50 cursor-pointer"
      title="Sipariş tutarını kullanıcıya iade et"
    >
      {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
      <span>İade Et</span>
    </button>
  );
}
