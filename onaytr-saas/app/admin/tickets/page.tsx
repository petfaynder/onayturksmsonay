"use client";

import { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { LifeBuoy, Send, Loader2, MessageSquare, Check, RotateCcw, Mail, Archive, Trash2, Eye } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ToastProvider';

export default function AdminTicketsPage() {
  const router = useRouter();
  const { showToast, showAlert, showConfirm } = useToast();
  const { data: session, status } = useSession();
  const dbUser = session?.user as any;

  const [activeTab, setActiveTab] = useState<'tickets' | 'contact'>('tickets');
  const [tickets, setTickets] = useState<any[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<any | null>(null);
  const [contactMessages, setContactMessages] = useState<any[]>([]);
  const [selectedContact, setSelectedContact] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Reply Form
  const [replyText, setReplyText] = useState('');
  const [isReplying, setIsReplying] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/auth/login');
    } else if (status === 'authenticated') {
      if (dbUser.role !== 'ADMIN') {
        router.push('/');
      } else {
        const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
        const deepTicketId = params?.get('id') || undefined;
        const tabParam = params?.get('tab');
        if (tabParam === 'contact') setActiveTab('contact');
        fetchTickets(deepTicketId);
        fetchContactMessages();
      }
    }
  }, [status]);

  const fetchTickets = async (selectId?: string) => {
    try {
      const res = await fetch('/api/admin/tickets');
      if (res.ok) {
        const data = await res.json();
        const list = data.tickets || [];
        setTickets(list);
        
        // Keep selected ticket updated or deep-link select
        if (selectId || selectedTicket) {
          const idToFind = selectId || selectedTicket?.id;
          const updated = list.find((t: any) => t.id === idToFind);
          if (updated) setSelectedTicket(updated);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchContactMessages = async () => {
    try {
      const res = await fetch('/api/admin/contact');
      if (res.ok) {
        const data = await res.json();
        const list = data.messages || [];
        setContactMessages(list);
        if (selectedContact) {
          const updated = list.find((m: any) => m.id === selectedContact.id);
          setSelectedContact(updated || null);
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleUpdateContactStatus = async (id: string, nextStatus: 'READ' | 'ARCHIVED' | 'UNREAD') => {
    try {
      const res = await fetch('/api/admin/contact', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status: nextStatus }),
      });
      if (res.ok) {
        await fetchContactMessages();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleDeleteContact = (id: string) => {
    showConfirm('Mesajı Sil', 'Bu iletişim mesajını kalıcı olarak silmek istediğinize emin misiniz?', async () => {
      try {
        const res = await fetch(`/api/admin/contact?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
        if (res.ok) {
          if (selectedContact?.id === id) setSelectedContact(null);
          showToast('İletişim mesajı silindi.', 'success');
          await fetchContactMessages();
        }
      } catch (e) {
        console.error(e);
      }
    });
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText || !selectedTicket) return;

    setIsReplying(true);
    try {
      const res = await fetch(`/api/tickets/${selectedTicket.id}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: replyText })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Yanıt gönderilemedi.');

      setReplyText('');
      showToast('Yanıt gönderildi.', 'success');
      await fetchTickets(); // Refresh replies
    } catch (err: any) {
      showAlert('Hata', err.message, 'error');
    } finally {
      setIsReplying(false);
    }
  };

  const handleUpdateStatus = async (newStatus: string) => {
    if (!selectedTicket) return;
    setIsUpdatingStatus(true);
    try {
      const res = await fetch(`/api/admin/tickets/${selectedTicket.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Durum güncellenemedi.');

      showToast('Talep durumu güncellendi.', 'success');
      await fetchTickets();
    } catch (err: any) {
      showAlert('Hata', err.message, 'error');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const getStatusBadge = (statusStr: string) => {
    switch (statusStr) {
      case 'OPEN':
        return <span className="px-2.5 py-1 bg-sky-50 text-sky-600 border border-sky-100 rounded-full text-xs font-black tracking-wider uppercase">Müşteri Yanıtı</span>;
      case 'IN_PROGRESS':
        return <span className="px-2.5 py-1 bg-amber-50 text-amber-600 border border-amber-100 rounded-full text-xs font-black tracking-wider uppercase">Biz Yanıtladık</span>;
      case 'RESOLVED':
        return <span className="px-2.5 py-1 bg-emerald-50 text-emerald-600 border border-emerald-100 rounded-full text-xs font-black tracking-wider uppercase">Çözüldü</span>;
      case 'CLOSED':
        return <span className="px-2.5 py-1 bg-slate-100 text-slate-500 border border-slate-200 rounded-full text-xs font-black tracking-wider uppercase">Kapandı</span>;
      default:
        return null;
    }
  };

  if (isLoading || status === 'loading') {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-teal-600" />
        <span className="text-slate-500 font-bold">Destek talepleri yükleniyor...</span>
      </div>
    );
  }

  const filteredTickets = tickets.filter((t) => {
    if (statusFilter === 'ALL') return true;
    return t.status === statusFilter;
  });

  const unreadContactsCount = contactMessages.filter((m) => m.status === 'UNREAD').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-slate-800 dark:text-white display-font">Destek & İletişim Yönetimi</h1>
          <p className="text-slate-500 dark:text-[#8B949E] mt-1">Kullanıcı destek biletlerini ve genel iletişim formu mesajlarını yönetin.</p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#161B22] border border-slate-200 dark:border-[#30363D] shadow-xs">
          <button
            type="button"
            onClick={() => setActiveTab('tickets')}
            className={`px-4 py-2 rounded-lg text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'tickets'
                ? 'bg-teal-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-[#8B949E] hover:bg-slate-50 dark:hover:bg-[#21262D]'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Destek Biletleri ({tickets.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('contact')}
            className={`px-4 py-2 rounded-lg text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'contact'
                ? 'bg-teal-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-[#8B949E] hover:bg-slate-50 dark:hover:bg-[#21262D]'
            }`}
          >
            <Mail className="h-3.5 w-3.5" />
            <span>İletişim Mesajları ({contactMessages.length})</span>
            {unreadContactsCount > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-rose-500 text-white font-black">
                {unreadContactsCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {activeTab === 'contact' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 min-h-[540px] lg:h-[620px]">
          <div className="glass-panel p-5 border border-white/60 dark:border-[#30363D] dark:bg-[#161B22]/90 flex flex-col h-full lg:col-span-1">
            <h2 className="text-lg font-black text-slate-800 dark:text-white display-font mb-4 flex items-center gap-2">
              <span className="bg-teal-100 text-teal-600 p-1.5 rounded-lg"><Mail className="h-4 w-4" /></span>
              Gelen Kutusu ({contactMessages.length})
            </h2>
            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {contactMessages.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-sm font-bold">
                  Henüz iletişim formundan gönderilmiş mesaj yok.
                </div>
              ) : (
                contactMessages.map((m) => {
                  const isSelected = selectedContact?.id === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setSelectedContact(m);
                        if (m.status === 'UNREAD') {
                          handleUpdateContactStatus(m.id, 'READ');
                        }
                      }}
                      className={`w-full p-4 rounded-2xl border transition-all text-left cursor-pointer ${
                        isSelected
                          ? 'bg-gradient-to-r from-teal-500 to-teal-600 text-white border-teal-400 shadow-md'
                          : 'bg-white/80 dark:bg-[#21262D] border-slate-200/70 dark:border-[#30363D] hover:border-teal-200 text-slate-700 dark:text-[#E6EDF3]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-black text-sm truncate">{m.name}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          m.status === 'UNREAD'
                            ? 'bg-rose-500 text-white'
                            : m.status === 'ARCHIVED'
                            ? 'bg-slate-200 text-slate-600'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}>
                          {m.status === 'UNREAD' ? 'Yeni' : m.status === 'ARCHIVED' ? 'Arşiv' : 'Okundu'}
                        </span>
                      </div>
                      <div className={`text-xs font-semibold truncate ${isSelected ? 'text-teal-100' : 'text-slate-500 dark:text-[#8B949E]'}`}>
                        {m.email}
                      </div>
                      <div className={`text-xs font-bold mt-1 truncate ${isSelected ? 'text-white' : 'text-slate-700 dark:text-slate-300'}`}>
                        {m.subject || 'Konusuz Mesaj'}
                      </div>
                      <span className={`text-[10px] font-bold block mt-1.5 ${isSelected ? 'text-teal-100/80' : 'text-slate-400'}`}>
                        {new Date(m.createdAt).toLocaleString('tr-TR')}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="glass-panel p-6 border border-white/60 dark:border-[#30363D] dark:bg-[#161B22]/90 flex flex-col h-full lg:col-span-2">
            {selectedContact ? (
              <div className="flex flex-col h-full text-left">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-[#30363D] pb-4 mb-4">
                  <div>
                    <span className="text-[11px] font-black uppercase text-teal-600 block">
                      {selectedContact.name} &lt;{selectedContact.email}&gt;
                    </span>
                    <h2 className="text-xl font-black text-slate-800 dark:text-white mt-0.5">
                      {selectedContact.subject || 'İletişim Mesajı'}
                    </h2>
                    <span className="text-xs text-slate-400 font-medium">
                      {new Date(selectedContact.createdAt).toLocaleString('tr-TR')}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`mailto:${selectedContact.email}?subject=${encodeURIComponent(`Re: ${selectedContact.subject || 'OnayTR İletişim'}`)}`}
                      className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <Mail className="h-3.5 w-3.5" /> E-posta Yanıtla
                    </a>
                    <button
                      type="button"
                      onClick={() => handleUpdateContactStatus(selectedContact.id, selectedContact.status === 'ARCHIVED' ? 'READ' : 'ARCHIVED')}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#21262D] hover:bg-slate-200 text-slate-700 dark:text-[#E6EDF3] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      {selectedContact.status === 'ARCHIVED' ? <Eye className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                      {selectedContact.status === 'ARCHIVED' ? 'Arşivden Çıkar' : 'Arşivle'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteContact(selectedContact.id)}
                      className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Sil
                    </button>
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto bg-slate-50/80 dark:bg-[#0D1117] border border-slate-100 dark:border-[#30363D] rounded-2xl p-5 text-sm text-slate-700 dark:text-[#E6EDF3] whitespace-pre-wrap leading-relaxed font-medium">
                  {selectedContact.message}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center text-slate-400 p-4 gap-2">
                <Mail className="h-12 w-12 text-slate-300" />
                <span className="font-bold text-sm">Okumak istediğiniz iletişim mesajını soldaki listeden seçin.</span>
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
      {/* Filter Options */}
      <div className="flex flex-wrap gap-2">
        {['ALL', 'OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'].map((filter) => (
          <button
            key={filter}
            onClick={() => setStatusFilter(filter)}
            className={`px-4 py-2 text-xs font-bold rounded-xl border transition-all ${
              statusFilter === filter
                ? 'bg-teal-600 border-teal-500 text-white shadow-sm'
                : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
            }`}
          >
            {filter === 'ALL' && 'Tümü'}
            {filter === 'OPEN' && 'Müşteri Yanıtları'}
            {filter === 'IN_PROGRESS' && 'Yanıtladıklarımız'}
            {filter === 'RESOLVED' && 'Çözüldü'}
            {filter === 'CLOSED' && 'Kapandı'}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-[600px]">
        {/* Ticket List Panel */}
        <div className="glass-panel p-5 border border-white/60 flex flex-col h-full lg:col-span-1">
          <h2 className="text-lg font-black text-slate-800 display-font mb-4 flex items-center gap-2">
            <span className="bg-teal-100 text-teal-600 p-1.5 rounded-lg"><MessageSquare className="h-4 w-4" /></span>
            Bilet Listesi ({filteredTickets.length})
          </h2>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {filteredTickets.length === 0 ? (
              <div className="text-center py-10 text-slate-400 text-sm font-bold">
                Bu filtreye uygun destek talebi bulunmuyor.
              </div>
            ) : (
              filteredTickets.map((t) => {
                const isSelected = selectedTicket?.id === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => setSelectedTicket(t)}
                    className={`w-full p-4 rounded-2xl border transition-all duration-200 text-left ${
                      isSelected
                        ? 'bg-gradient-to-r from-teal-500 to-teal-600 text-white border-teal-400 shadow-[0_4px_12px_rgba(13,148,136,0.2)]'
                        : 'bg-white/80 border-white hover:border-teal-100 hover:bg-white text-slate-700'
                    }`}
                  >
                    <div className="flex justify-between items-start mb-2">
                      <span className="font-black text-sm truncate max-w-[150px]">{t.subject}</span>
                      {getStatusBadge(t.status)}
                    </div>
                    <div className={`text-xs font-semibold mb-1 ${isSelected ? 'text-teal-100' : 'text-slate-500'}`}>
                      Gönderen: {t.user?.email}
                    </div>
                    <p className={`text-xs truncate mb-2 ${isSelected ? 'text-teal-100/80' : 'text-slate-400'}`}>{t.message}</p>
                    <span className={`text-[10px] font-bold block ${isSelected ? 'text-teal-100/70' : 'text-slate-400'}`}>
                      {new Date(t.createdAt).toLocaleDateString('tr-TR')} - {new Date(t.createdAt).toLocaleTimeString('tr-TR')}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Reply & Thread Panel */}
        <div className="glass-panel p-6 border border-white/60 flex flex-col h-full lg:col-span-2 relative overflow-hidden">
          
          {selectedTicket ? (
            <div className="flex flex-col h-full">
              {/* Ticket Top bar */}
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4 shrink-0">
                <div className="text-left">
                  <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">MÜŞTERİ: {selectedTicket.user?.email}</span>
                  <h2 className="text-lg font-black text-slate-800 display-font">{selectedTicket.subject}</h2>
                </div>
                <div className="flex items-center gap-2">
                  {getStatusBadge(selectedTicket.status)}
                </div>
              </div>

              {/* Quick Actions */}
              <div className="flex flex-wrap items-center gap-2 mb-4 p-2 bg-slate-50 border border-slate-100 rounded-xl shrink-0">
                 <span className="text-xs font-bold text-slate-500 ml-2">Durum Değiştir:</span>
                 {selectedTicket.status !== 'OPEN' && (
                   <button 
                     type="button"
                     onClick={() => handleUpdateStatus('OPEN')}
                     disabled={isUpdatingStatus}
                     className="px-3 py-1 bg-sky-100 hover:bg-sky-200 text-sky-700 text-xs font-bold rounded-lg border border-sky-200 flex items-center gap-1 transition-all cursor-pointer"
                   >
                     <RotateCcw className="h-3.5 w-3.5" /> Yeniden Aç
                   </button>
                 )}
                 <button 
                   type="button"
                   onClick={() => handleUpdateStatus('RESOLVED')}
                   disabled={isUpdatingStatus}
                   className="px-3 py-1 bg-emerald-100 hover:bg-emerald-200 text-emerald-700 text-xs font-bold rounded-lg border border-emerald-200 flex items-center gap-1 transition-all cursor-pointer"
                 >
                   <Check className="h-3.5 w-3.5" /> Çözüldü Yap
                 </button>
                 <button 
                   type="button"
                   onClick={() => handleUpdateStatus('CLOSED')}
                   disabled={isUpdatingStatus}
                   className="px-3 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold rounded-lg border border-slate-300 flex items-center gap-1 transition-all cursor-pointer"
                 >
                   Kapandı Yap
                 </button>
              </div>

              {/* Message scroll thread */}
              <div className="flex-1 overflow-y-auto space-y-4 mb-4 pr-1">
                
                {/* Original Ticket Description */}
                <div className="flex items-start gap-3 justify-start max-w-[80%]">
                  <div className="h-8 w-8 rounded-full bg-slate-200 flex items-center justify-center font-bold text-xs text-slate-600 shrink-0 uppercase shadow-sm">
                    U
                  </div>
                  <div className="bg-slate-100 border border-slate-200/50 p-4 rounded-3xl rounded-tl-none shadow-sm text-left">
                     <p className="text-sm text-slate-800 leading-relaxed font-medium">{selectedTicket.message}</p>
                     <span className="block text-[8px] text-slate-400 font-bold mt-2">
                       {new Date(selectedTicket.createdAt).toLocaleTimeString('tr-TR')}
                     </span>
                  </div>
                </div>

                {/* Ticket Replies */}
                {selectedTicket.replies?.map((reply: any) => {
                  const isReplyAdmin = reply.isAdmin;
                  return (
                    <div 
                      key={reply.id} 
                      className={`flex items-start gap-3 max-w-[80%] ${
                        isReplyAdmin ? 'ml-auto justify-end' : 'justify-start'
                      }`}
                    >
                      {!isReplyAdmin && (
                        <div className="h-8 w-8 rounded-full bg-slate-200 flex items-center justify-center font-bold text-xs text-slate-600 shrink-0 uppercase shadow-sm">
                          U
                        </div>
                      )}
                      <div className={`p-4 rounded-3xl shadow-sm text-left ${
                        isReplyAdmin 
                          ? 'bg-teal-500 text-white rounded-tr-none' 
                          : 'bg-slate-100 border border-slate-200/50 rounded-tl-none'
                      }`}>
                         <p className="text-sm leading-relaxed font-medium">{reply.message}</p>
                         <span className={`block text-[8px] mt-2 font-bold ${isReplyAdmin ? 'text-teal-100' : 'text-slate-400'}`}>
                           {isReplyAdmin ? 'Siz (Destek Ekibi)' : 'Kullanıcı'} • {new Date(reply.createdAt).toLocaleTimeString('tr-TR')}
                         </span>
                      </div>
                      {isReplyAdmin && (
                        <div className="h-8 w-8 rounded-full bg-teal-100 text-teal-600 flex items-center justify-center font-black text-xs shrink-0 shadow-sm border border-teal-200">
                          DS
                        </div>
                      )}
                    </div>
                  );
                })}

              </div>

              {/* Ticket Input form */}
              <form onSubmit={handleSendReply} className="flex gap-2 items-center border-t border-slate-100 pt-4 shrink-0">
                <input
                  type="text"
                  required
                  placeholder="Kullanıcıya yanıt gönderin..."
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  className="flex-1 px-4 py-3.5 bg-slate-50 border border-slate-200 focus:border-teal-400 rounded-xl text-sm outline-none transition-all shadow-inner"
                />
                <button
                  type="submit"
                  disabled={isReplying || !replyText}
                  className="p-3.5 bg-teal-500 hover:bg-teal-600 disabled:bg-slate-300 text-white rounded-xl transition-all shadow-md flex items-center justify-center shrink-0"
                >
                  {isReplying ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
                </button>
              </form>
            </div>
          ) : (
            /* Placeholder */
            <div className="flex-1 flex flex-col items-center justify-center text-center text-slate-400 p-4 gap-2">
              <LifeBuoy className="h-12 w-12 text-slate-300 animate-float" style={{ animationDuration: '6s' }} />
              <span className="font-bold text-sm">Lütfen soldaki bilet listesinden işlem yapmak istediğiniz destek biletini seçin.</span>
            </div>
          )}

        </div>
      </div>
        </>
      )}
    </div>
  );
}
