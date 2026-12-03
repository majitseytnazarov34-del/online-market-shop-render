import React, { useState, useEffect, useMemo } from 'react';
import {
  Handshake,
  Plus,
  Search,
  Edit3,
  Ban,
  CheckCircle2,
  AlertCircle,
  Wallet,
  Clock,
  Copy,
  Check,
  X,
  Users,
  ShieldCheck,
  XCircle,
  UserPlus,
  KeyRound,
  Trash2,
} from 'lucide-react';
import {
  AffiliateApplication,
  AffiliateApplicationStatus,
  AffiliatePartner,
  AffiliatePayout,
} from '../../../types/index.ts';
import { apiRequest } from '../../../lib/api.ts';
import { suggestReferralCodeFromApplicant } from '../../../lib/affiliateCommission.ts';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';
import { useBrand } from '../../../brand/BrandContext.tsx';

export const AffiliatesView: React.FC = () => {
  const { t, dateLocale } = useLanguage();
  const { brandName } = useBrand();

  const [activeSubTab, setActiveSubTab] = useState<'partners' | 'applications' | 'payouts'>('partners');
  const [affiliates, setAffiliates] = useState<AffiliatePartner[]>([]);
  const [payouts, setPayouts] = useState<AffiliatePayout[]>([]);
  const [applications, setApplications] = useState<AffiliateApplication[]>([]);
  const [appStatusFilter, setAppStatusFilter] = useState<'ALL' | AffiliateApplicationStatus>('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedCodeId, setCopiedCodeId] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create / Edit Partner Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPartner, setEditingPartner] = useState<AffiliatePartner | null>(null);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [status, setStatus] = useState<'ACTIVE' | 'BLOCKED'>('ACTIVE');
  const [commissionOverrideEnabled, setCommissionOverrideEnabled] = useState(false);
  const [customCommissionModel, setCustomCommissionModel] = useState<'CPL' | 'CPS'>('CPL');
  const [customCommissionValue, setCustomCommissionValue] = useState('35000');
  const [paymentDetails, setPaymentDetails] = useState('');
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Payout Action Modal
  const [payoutActionModal, setPayoutActionModal] = useState<{
    payout: AffiliatePayout;
    action: 'APPROVED' | 'REJECTED';
  } | null>(null);
  const [payoutAdminNote, setPayoutAdminNote] = useState('');
  const [isProcessingPayout, setIsProcessingPayout] = useState(false);

  // Application Approve / Reject Modals & One-Time Credentials
  const [approveModalApp, setApproveModalApp] = useState<AffiliateApplication | null>(null);
  const [approveUsername, setApproveUsername] = useState('');
  const [approveRefCode, setApproveRefCode] = useState('');
  const [approvePassword, setApprovePassword] = useState('');
  const [approveAdminNote, setApproveAdminNote] = useState('');
  const [appModalError, setAppModalError] = useState<string | null>(null);
  const [isProcessingApp, setIsProcessingApp] = useState(false);

  const [rejectModalApp, setRejectModalApp] = useState<AffiliateApplication | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [issuedCredentials, setIssuedCredentials] = useState<{
    fullName: string;
    username: string;
    email: string;
    tempPassword: string;
    referralCode: string;
  } | null>(null);
  const [copiedCredentials, setCopiedCredentials] = useState(false);

  // Delete Partner Modal
  const [partnerToDelete, setPartnerToDelete] = useState<AffiliatePartner | null>(null);
  const [isDeletingPartner, setIsDeletingPartner] = useState(false);
  const [deletePartnerError, setDeletePartnerError] = useState<string | null>(null);

  const showBanner = (type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 5000);
  };

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [affData, payData, appData] = await Promise.all([
        apiRequest<{ affiliates: AffiliatePartner[] }>('/api/affiliates'),
        apiRequest<{ payouts: AffiliatePayout[] }>('/api/affiliates/payouts'),
        apiRequest<{ applications: AffiliateApplication[] }>('/api/affiliates/applications'),
      ]);
      setAffiliates(affData.affiliates || []);
      setPayouts(payData.payouts || []);
      setApplications(appData.applications || []);
    } catch (err: any) {
      showBanner('error', err.message || t.affiliates.errLoad);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const kpis = useMemo(() => {
    let activePartners = 0;
    let holdBalance = 0;
    let availableBalance = 0;
    let paidTotal = 0;

    for (const a of affiliates) {
      if (a.status === 'ACTIVE') activePartners += 1;
      holdBalance += a.stats?.holdBalance || 0;
      availableBalance += a.stats?.availableBalance || 0;
      paidTotal += a.stats?.paidTotal || 0;
    }

    const pendingPayoutsCount = payouts.filter(p => p.status === 'PENDING').length;
    const pendingAppsCount = applications.filter(app => app.status === 'PENDING').length;

    return {
      totalPartners: affiliates.length,
      activePartners,
      holdBalance,
      availableBalance,
      paidTotal,
      pendingPayoutsCount,
      pendingAppsCount,
    };
  }, [affiliates, payouts, applications]);

  const filteredAffiliates = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return affiliates;
    return affiliates.filter(
      a =>
        a.fullName.toLowerCase().includes(q) ||
        a.username.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.referralCode.toLowerCase().includes(q)
    );
  }, [affiliates, searchTerm]);

  const filteredApplications = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return applications.filter(app => {
      if (appStatusFilter !== 'ALL' && app.status !== appStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        app.fullName.toLowerCase().includes(q) ||
        app.username.toLowerCase().includes(q) ||
        app.email.toLowerCase().includes(q) ||
        app.phone.toLowerCase().includes(q) ||
        app.telegram.toLowerCase().includes(q) ||
        app.trafficSources.toLowerCase().includes(q)
      );
    });
  }, [applications, appStatusFilter, searchTerm]);

  const openCreateModal = () => {
    setEditingPartner(null);
    setFullName('');
    setUsername('');
    setEmail('');
    setPhone('');
    setPassword('');
    setReferralCode('');
    setStatus('ACTIVE');
    setCommissionOverrideEnabled(false);
    setCustomCommissionModel('CPL');
    setCustomCommissionValue('35000');
    setPaymentDetails('');
    setNotes('');
    setModalError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (partner: AffiliatePartner) => {
    setEditingPartner(partner);
    setFullName(partner.fullName || '');
    setUsername(partner.username || '');
    setEmail(partner.email || '');
    setPhone(partner.phone || '');
    setPassword('');
    setReferralCode(partner.referralCode || '');
    setStatus(partner.status === 'BLOCKED' ? 'BLOCKED' : 'ACTIVE');
    setCommissionOverrideEnabled(Boolean(partner.commissionOverrideEnabled));
    setCustomCommissionModel(partner.customCommissionModel === 'CPS' ? 'CPS' : 'CPL');
    setCustomCommissionValue(
      String(
        partner.customCommissionValue ??
          (partner.customCommissionModel === 'CPS' ? 15 : 35000)
      )
    );
    setPaymentDetails(partner.paymentDetails || '');
    setNotes(partner.notes || '');
    setModalError(null);
    setIsModalOpen(true);
  };

  const handleSavePartner = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setIsSaving(true);

    try {
      const payload: Record<string, any> = {
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        referralCode: referralCode.trim().toUpperCase(),
        status,
        commissionOverrideEnabled,
        customCommissionModel: commissionOverrideEnabled ? customCommissionModel : null,
        customCommissionValue: commissionOverrideEnabled
          ? Number(customCommissionValue || 0)
          : null,
        paymentDetails: paymentDetails.trim(),
        notes: notes.trim(),
      };

      if (!editingPartner) {
        payload.username = username.trim().toLowerCase();
        payload.password = password;
        await apiRequest('/api/affiliates', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showBanner('success', t.affiliates.bannerCreated);
      } else {
        if (password.trim()) {
          payload.password = password.trim();
        }
        await apiRequest(`/api/affiliates/${editingPartner.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showBanner('success', t.affiliates.bannerUpdated);
      }

      setIsModalOpen(false);
      await loadData();
    } catch (err: any) {
      setModalError(err.message || t.affiliates.errSave);
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleBlock = async (partner: AffiliatePartner) => {
    const nextStatus = partner.status === 'ACTIVE' ? 'BLOCKED' : 'ACTIVE';
    try {
      await apiRequest(`/api/affiliates/${partner.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus }),
      });
      showBanner('success', `${t.affiliates.bannerStatusChanged} (${partner.fullName})`);
      await loadData();
    } catch (err: any) {
      showBanner('error', err.message || t.affiliates.errSave);
    }
  };

  const handleConfirmDeletePartner = async () => {
    if (!partnerToDelete || isDeletingPartner) return;
    setDeletePartnerError(null);
    setIsDeletingPartner(true);
    try {
      await apiRequest(`/api/affiliates/${partnerToDelete.id}`, {
        method: 'DELETE',
      });
      setPartnerToDelete(null);
      showBanner('success', t.affiliates.bannerDeleted);
      await loadData();
    } catch (err: any) {
      setDeletePartnerError(err.message || t.affiliates.errDelete);
    } finally {
      setIsDeletingPartner(false);
    }
  };

  const handleCopyPartnerLink = (partner: AffiliatePartner) => {
    const link = `${window.location.origin}/?ref=${encodeURIComponent(partner.referralCode)}`;
    navigator.clipboard.writeText(link);
    setCopiedCodeId(partner.id);
    setTimeout(() => setCopiedCodeId(null), 2000);
  };

  const handleConfirmPayoutAction = async () => {
    if (!payoutActionModal) return;
    setIsProcessingPayout(true);
    try {
      await apiRequest(`/api/affiliates/payouts/${payoutActionModal.payout.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: payoutActionModal.action,
          adminNote: payoutAdminNote.trim(),
        }),
      });
      setPayoutActionModal(null);
      setPayoutAdminNote('');
      showBanner('success', t.affiliates.bannerPayoutUpdated);
      await loadData();
    } catch (err: any) {
      showBanner('error', err.message || t.affiliates.errPayout);
    } finally {
      setIsProcessingPayout(false);
    }
  };

  const openApproveAppModal = (app: AffiliateApplication) => {
    setApproveModalApp(app);
    setApproveUsername(app.username);
    setApproveRefCode(suggestReferralCodeFromApplicant(app.username, app.fullName));
    setApprovePassword('');
    setApproveAdminNote('');
    setAppModalError(null);
  };

  const handleConfirmApproveApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveModalApp) return;
    setAppModalError(null);
    setIsProcessingApp(true);

    try {
      const res = await apiRequest<{
        success: boolean;
        credentials: {
          username: string;
          email: string;
          tempPassword: string;
          referralCode: string;
        };
      }>(`/api/affiliates/applications/${approveModalApp.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({
          username: approveUsername.trim().toLowerCase(),
          referralCode: approveRefCode.trim().toUpperCase(),
          password: approvePassword.trim() || undefined,
          adminNote: approveAdminNote.trim() || undefined,
        }),
      });

      setIssuedCredentials({
        fullName: approveModalApp.fullName,
        username: res.credentials.username,
        email: res.credentials.email,
        tempPassword: res.credentials.tempPassword,
        referralCode: res.credentials.referralCode,
      });
      setCopiedCredentials(false);
      setApproveModalApp(null);
      showBanner('success', t.affiliates.appBannerApproved);
      await loadData();
    } catch (err: any) {
      setAppModalError(err.message || t.affiliates.appErrProcess);
    } finally {
      setIsProcessingApp(false);
    }
  };

  const openRejectAppModal = (app: AffiliateApplication) => {
    setRejectModalApp(app);
    setRejectReason('');
    setAppModalError(null);
  };

  const handleConfirmRejectApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectModalApp) return;
    setAppModalError(null);
    setIsProcessingApp(true);

    try {
      await apiRequest(`/api/affiliates/applications/${rejectModalApp.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({
          rejectionReason: rejectReason.trim() || undefined,
        }),
      });

      setRejectModalApp(null);
      setRejectReason('');
      showBanner('success', t.affiliates.appBannerRejected);
      await loadData();
    } catch (err: any) {
      setAppModalError(err.message || t.affiliates.appErrProcess);
    } finally {
      setIsProcessingApp(false);
    }
  };

  const handleCopyIssuedCredentials = () => {
    if (!issuedCredentials) return;
    const portalUrl = `${window.location.origin}/partner`;
    const text = [
      `${brandName} — CPA Hamkor Kabineti`,
      `Kirish havolasi: ${portalUrl}`,
      `Login: ${issuedCredentials.username}`,
      `Vaqtinchalik parol: ${issuedCredentials.tempPassword}`,
      `Referral kod: ${issuedCredentials.referralCode}`,
    ].join('\n');
    navigator.clipboard.writeText(text);
    setCopiedCredentials(true);
    setTimeout(() => setCopiedCredentials(false), 2500);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-5 shadow-xs dark:shadow-none">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Handshake className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{t.affiliates.title}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">{t.affiliates.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="w-full sm:w-auto justify-center px-4 py-2.5 min-h-[42px] rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs transition flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>{t.affiliates.addPartnerBtn}</span>
        </button>
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center gap-2 ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-500/40 dark:text-emerald-200'
              : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-500/40 dark:text-red-200'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 shadow-xs dark:shadow-none">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">{t.affiliates.kpiTotalPartners}</div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">{kpis.totalPartners}</div>
        </div>
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 shadow-xs dark:shadow-none">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">{t.affiliates.kpiActivePartners}</div>
          <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">{kpis.activePartners}</div>
        </div>
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 shadow-xs dark:shadow-none">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">{t.affiliates.kpiHoldBalance}</div>
          <div className="text-xl font-black text-amber-600 dark:text-amber-300 mt-1 tabular-nums">
            {kpis.holdBalance.toLocaleString(dateLocale)} <span className="text-xs font-semibold">{t.common.currency}</span>
          </div>
        </div>
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 shadow-xs dark:shadow-none">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">{t.affiliates.kpiAvailableBalance}</div>
          <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
            {kpis.availableBalance.toLocaleString(dateLocale)} <span className="text-xs font-semibold">{t.common.currency}</span>
          </div>
        </div>
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 col-span-2 sm:col-span-1 shadow-xs dark:shadow-none">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">{t.affiliates.kpiPaidTotal}</div>
          <div className="text-xl font-black text-slate-800 dark:text-zinc-200 mt-1 tabular-nums">
            {kpis.paidTotal.toLocaleString(dateLocale)} <span className="text-xs font-semibold">{t.common.currency}</span>
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-[#18181c] border border-slate-200 dark:border-[#2e2f36] rounded-xl">
          <button
            type="button"
            onClick={() => setActiveSubTab('partners')}
            className={`px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-bold transition flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'partners'
                ? 'bg-amber-500 text-black shadow-sm'
                : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span>{t.affiliates.tabPartners}</span>
            <span className="text-[10px] font-mono tabular-nums opacity-80">({affiliates.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('applications')}
            className={`px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-bold transition flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'applications'
                ? 'bg-amber-500 text-black shadow-sm'
                : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5 shrink-0" />
            <span>{t.affiliates.tabApplications}</span>
            {kpis.pendingAppsCount > 0 ? (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums bg-red-500 text-white">
                {kpis.pendingAppsCount}
              </span>
            ) : (
              <span className="text-[10px] font-mono tabular-nums opacity-80">({applications.length})</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('payouts')}
            className={`px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-bold transition flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'payouts'
                ? 'bg-amber-500 text-black shadow-sm'
                : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Wallet className="w-3.5 h-3.5 shrink-0" />
            <span>{t.affiliates.tabPayouts}</span>
            {kpis.pendingPayoutsCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums bg-red-500 text-white">
                {kpis.pendingPayoutsCount}
              </span>
            )}
          </button>
        </div>

        {(activeSubTab === 'partners' || activeSubTab === 'applications') && (
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder={t.affiliates.searchPlaceholder}
              className="w-full min-h-[40px] bg-white dark:bg-[#1c1c20] border border-slate-300 dark:border-[#32343d] rounded-xl pl-10 pr-3.5 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
            />
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl py-12 text-center text-slate-500 dark:text-zinc-400 text-xs">
          <div className="w-6 h-6 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
          <span>{t.common.loading}</span>
        </div>
      ) : activeSubTab === 'applications' ? (
        <div className="space-y-3">
          {/* Status filter pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'ALL', label: t.affiliates.appFilterAll, count: applications.length },
                {
                  id: 'PENDING',
                  label: t.affiliates.appFilterPending,
                  count: applications.filter(a => a.status === 'PENDING').length,
                },
                {
                  id: 'APPROVED',
                  label: t.affiliates.appFilterApproved,
                  count: applications.filter(a => a.status === 'APPROVED').length,
                },
                {
                  id: 'REJECTED',
                  label: t.affiliates.appFilterRejected,
                  count: applications.filter(a => a.status === 'REJECTED').length,
                },
              ] as const
            ).map(f => (
              <button
                key={f.id}
                type="button"
                onClick={() => setAppStatusFilter(f.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-1.5 ${
                  appStatusFilter === f.id
                    ? 'bg-amber-500 text-black border-amber-500'
                    : 'bg-white dark:bg-[#1c1c20] text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-[#2e2f36] hover:border-amber-500/50'
                }`}
              >
                <span>{f.label}</span>
                <span className="text-[10px] font-mono opacity-80">({f.count})</span>
              </button>
            ))}
          </div>

          {filteredApplications.length === 0 ? (
            <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl py-12 text-center text-xs text-slate-500 dark:text-zinc-500">
              {t.affiliates.appEmpty}
            </div>
          ) : (
            <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl overflow-hidden shadow-xs dark:shadow-none">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[880px]">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[#2e2f36] text-slate-500 dark:text-zinc-400 font-semibold uppercase text-[10px] tracking-wider bg-slate-50 dark:bg-[#16171b]">
                      <th className="py-3 px-4">{t.affiliates.appColApplicant}</th>
                      <th className="py-3 px-4">{t.affiliates.appColContacts}</th>
                      <th className="py-3 px-4">{t.affiliates.appColTraffic}</th>
                      <th className="py-3 px-4">{t.affiliates.appColDate}</th>
                      <th className="py-3 px-4">{t.affiliates.appColStatus}</th>
                      <th className="py-3 px-4 text-right">{t.affiliates.appColActions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#2e2f36] text-slate-700 dark:text-zinc-300">
                    {filteredApplications.map(app => (
                      <tr key={app.id} className="hover:bg-slate-50 dark:hover:bg-[#222227] transition">
                        <td className="py-3.5 px-4 align-top">
                          <div className="font-bold text-slate-900 dark:text-white">{app.fullName}</div>
                          <div className="text-[11px] font-mono text-amber-700 dark:text-amber-300">
                            @{app.username}
                          </div>
                          {app.affiliateReferralCode && (
                            <div className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 mt-0.5">
                              ref: {app.affiliateReferralCode}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 align-top space-y-0.5 text-[11px]">
                          <div className="font-mono text-slate-800 dark:text-zinc-200">{app.phone}</div>
                          <div className="text-slate-500 dark:text-zinc-400">{app.email}</div>
                          {app.telegram && (
                            <div className="font-mono text-sky-600 dark:text-sky-400">{app.telegram}</div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 align-top max-w-sm">
                          <p className="text-xs text-slate-700 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap break-words">
                            {app.trafficSources}
                          </p>
                          {app.rejectionReason && (
                            <div className="mt-1.5 text-[11px] text-red-600 dark:text-red-400">
                              {app.rejectionReason}
                            </div>
                          )}
                          {app.adminNote && (
                            <div className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400">
                              {app.adminNote}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 align-top text-[11px] text-slate-500 dark:text-zinc-400 whitespace-nowrap tabular-nums">
                          {new Date(app.createdAt).toLocaleString(dateLocale)}
                        </td>

                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          {app.status === 'PENDING' && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 dark:bg-amber-500/15 dark:border-amber-500/35 dark:text-amber-300 text-[11px] font-bold">
                              <Clock className="w-3 h-3 shrink-0" />
                              {t.affiliates.appStatusPending}
                            </span>
                          )}
                          {app.status === 'APPROVED' && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/35 dark:text-emerald-300 text-[11px] font-bold">
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              {t.affiliates.appStatusApproved}
                            </span>
                          )}
                          {app.status === 'REJECTED' && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-red-50 border border-red-200 text-red-700 dark:bg-red-500/15 dark:border-red-500/35 dark:text-red-300 text-[11px] font-bold">
                              <XCircle className="w-3 h-3 shrink-0" />
                              {t.affiliates.appStatusRejected}
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                          {app.status === 'PENDING' ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openApproveAppModal(app)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
                              >
                                {t.affiliates.appApproveBtn}
                              </button>
                              <button
                                type="button"
                                onClick={() => openRejectAppModal(app)}
                                className="px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 dark:bg-red-950/60 dark:hover:bg-red-900/60 dark:text-red-200 dark:border-red-500/35 text-[11px] font-bold cursor-pointer"
                              >
                                {t.affiliates.appRejectBtn}
                              </button>
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-500 dark:text-zinc-500">
                              {app.reviewedBy ? `${t.affiliates.appReviewedByPrefix} ${app.reviewedBy}` : '—'}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : activeSubTab === 'partners' ? (
        filteredAffiliates.length === 0 ? (
          <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl py-12 text-center space-y-3">
            <p className="text-xs text-slate-500 dark:text-zinc-400">{t.affiliates.emptyPartners}</p>
            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.affiliates.addPartnerBtn}</span>
            </button>
          </div>
        ) : (
          <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl overflow-hidden shadow-xs dark:shadow-none">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[860px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#2e2f36] text-slate-500 dark:text-zinc-400 font-semibold uppercase text-[10px] tracking-wider bg-slate-50 dark:bg-[#16171b]">
                    <th className="py-3 px-4">{t.affiliates.colPartner}</th>
                    <th className="py-3 px-4">{t.affiliates.colRefCode}</th>
                    <th className="py-3 px-4">{t.affiliates.colCommissionRate}</th>
                    <th className="py-3 px-4">{t.affiliates.colLeadsStats}</th>
                    <th className="py-3 px-4">{t.affiliates.colBalances}</th>
                    <th className="py-3 px-4">{t.affiliates.colStatus}</th>
                    <th className="py-3 px-4 text-right">{t.affiliates.colActions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#2e2f36] text-slate-700 dark:text-zinc-300">
                  {filteredAffiliates.map(partner => {
                    const stats = partner.stats;
                    const isActive = partner.status === 'ACTIVE';

                    return (
                      <tr key={partner.id} className="hover:bg-slate-50 dark:hover:bg-[#222227] transition">
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-slate-900 dark:text-white">{partner.fullName}</div>
                          <div className="text-[11px] text-slate-500 dark:text-zinc-400 font-mono">
                            @{partner.username} · {partner.email}
                          </div>
                          {partner.phone && (
                            <div className="text-[10px] text-slate-500 dark:text-zinc-500 font-mono">{partner.phone}</div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <span className="font-mono font-bold text-amber-700 dark:text-amber-300">{partner.referralCode}</span>
                            <button
                              type="button"
                              onClick={() => handleCopyPartnerLink(partner)}
                              title={`?ref=${partner.referralCode}`}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
                            >
                              {copiedCodeId === partner.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap tabular-nums">
                          {partner.commissionOverrideEnabled ? (
                            <span className="text-amber-700 dark:text-amber-300 font-semibold">
                              {t.affiliates.rateIndividualPrefix} {partner.customCommissionModel}{' '}
                              {partner.customCommissionModel === 'CPS'
                                ? `${partner.customCommissionValue}%`
                                : `${Number(partner.customCommissionValue || 0).toLocaleString(dateLocale)} ${t.common.currency}`}
                            </span>
                          ) : (
                            <span className="text-slate-500 dark:text-zinc-400">{t.affiliates.rateProductDefault}</span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap tabular-nums">
                          <div>
                            <span className="text-slate-500 dark:text-zinc-400">{t.affiliates.leadsTotalPrefix}</span>{' '}
                            <span className="font-bold text-slate-900 dark:text-white">{stats?.totalLeads || 0}</span>
                          </div>
                          <div className="text-[11px]">
                            <span className="text-slate-500 dark:text-zinc-400">{t.affiliates.leadsApprovedPrefix}</span>{' '}
                            <span className="font-bold text-emerald-600 dark:text-emerald-400">{stats?.approvedLeads || 0}</span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap tabular-nums text-[11px] space-y-0.5">
                          <div>
                            <span className="text-slate-500 dark:text-zinc-400">{t.affiliates.balHold}</span>{' '}
                            <span className="font-semibold text-amber-600 dark:text-amber-300">
                              {(stats?.holdBalance || 0).toLocaleString(dateLocale)} {t.common.currency}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-zinc-400">{t.affiliates.balAvailable}</span>{' '}
                            <span className="font-bold text-emerald-600 dark:text-emerald-400">
                              {(stats?.availableBalance || 0).toLocaleString(dateLocale)} {t.common.currency}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-zinc-400">{t.affiliates.balPaid}</span>{' '}
                            <span className="text-slate-700 dark:text-zinc-300">
                              {(stats?.paidTotal || 0).toLocaleString(dateLocale)} {t.common.currency}
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border ${
                              isActive
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                                : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30'
                            }`}
                          >
                            {isActive ? (
                              <ShieldCheck className="w-3 h-3 shrink-0" />
                            ) : (
                              <Ban className="w-3 h-3 shrink-0" />
                            )}
                            <span>{isActive ? t.affiliates.statusActive : t.affiliates.statusBlocked}</span>
                          </span>
                        </td>

                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(partner)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-slate-700 dark:text-zinc-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>{t.affiliates.editBtn}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleBlock(partner)}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer border ${
                                isActive
                                  ? 'bg-red-50 hover:bg-red-100 text-red-700 border-red-200 dark:bg-red-950/50 dark:hover:bg-red-900/60 dark:text-red-300 dark:border-red-500/30'
                                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/60 dark:text-emerald-300 dark:border-emerald-500/30'
                              }`}
                            >
                              <Ban className="w-3 h-3" />
                              <span>{isActive ? t.affiliates.blockBtn : t.affiliates.unblockBtn}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDeletePartnerError(null);
                                setPartnerToDelete(partner);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-red-50 text-red-600 border border-slate-200 dark:bg-[#222227] dark:hover:bg-red-950/70 dark:text-red-400 dark:border-[#32343d] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>{t.affiliates.deleteBtn}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : payouts.length === 0 ? (
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl py-12 text-center text-xs text-slate-500 dark:text-zinc-500">
          {t.affiliates.emptyPayouts}
        </div>
      ) : (
        <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl overflow-hidden shadow-xs dark:shadow-none">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[780px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#2e2f36] text-slate-500 dark:text-zinc-400 font-semibold uppercase text-[10px] tracking-wider bg-slate-50 dark:bg-[#16171b]">
                  <th className="py-3 px-4">{t.affiliates.payoutColPartner}</th>
                  <th className="py-3 px-4">{t.affiliates.payoutColAmount}</th>
                  <th className="py-3 px-4">{t.affiliates.payoutColDetails}</th>
                  <th className="py-3 px-4">{t.affiliates.payoutColDate}</th>
                  <th className="py-3 px-4">{t.affiliates.payoutColStatus}</th>
                  <th className="py-3 px-4 text-right">{t.affiliates.payoutColActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#2e2f36] text-slate-700 dark:text-zinc-300">
                {payouts.map(payout => (
                  <tr key={payout.id} className="hover:bg-slate-50 dark:hover:bg-[#222227] transition">
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900 dark:text-white">{payout.affiliateName}</div>
                      <div className="text-[11px] font-mono text-amber-700 dark:text-amber-300">
                        @{payout.affiliateUsername} · {payout.affiliateCode}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 font-black text-emerald-600 dark:text-emerald-400 whitespace-nowrap tabular-nums">
                      {payout.amount.toLocaleString(dateLocale)} {t.common.currency}
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="text-slate-800 dark:text-zinc-200 font-mono text-[11px] break-all max-w-xs">
                        {payout.paymentDetails}
                      </div>
                      {payout.adminNote && (
                        <div className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5">{payout.adminNote}</div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-slate-500 dark:text-zinc-400 text-[11px] whitespace-nowrap tabular-nums">
                      {new Date(payout.createdAt).toLocaleString(dateLocale)}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {payout.status === 'PENDING' && (
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 dark:bg-amber-500/15 dark:border-amber-500/35 dark:text-amber-300 text-[11px] font-bold">
                          <Clock className="w-3 h-3 shrink-0" />
                          {t.affiliates.payoutPending}
                        </span>
                      )}
                      {payout.status === 'APPROVED' && (
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/35 dark:text-emerald-300 text-[11px] font-bold">
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                          {t.affiliates.payoutApproved}
                        </span>
                      )}
                      {payout.status === 'REJECTED' && (
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-red-50 border border-red-200 text-red-700 dark:bg-red-500/15 dark:border-red-500/35 dark:text-red-300 text-[11px] font-bold">
                          <XCircle className="w-3 h-3 shrink-0" />
                          {t.affiliates.payoutRejected}
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {payout.status === 'PENDING' ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setPayoutAdminNote('');
                              setPayoutActionModal({ payout, action: 'APPROVED' });
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
                          >
                            {t.affiliates.payoutApproveBtn}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPayoutAdminNote('');
                              setPayoutActionModal({ payout, action: 'REJECTED' });
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 dark:bg-red-950/60 dark:hover:bg-red-800 dark:text-red-200 dark:border-red-500/35 text-[11px] font-bold cursor-pointer"
                          >
                            {t.affiliates.payoutRejectBtn}
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-500 dark:text-zinc-500">{payout.processedBy || '—'}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Partner Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-[#2e2f36]">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Handshake className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>
                  {editingPartner ? t.affiliates.modalEditTitle : t.affiliates.modalCreateTitle}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#222227] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-500/40 text-xs text-red-800 dark:text-red-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleSavePartner} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.affiliates.fullNameLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={e => setFullName(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.affiliates.usernameLabel}
                  </label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingPartner)}
                    value={username}
                    onChange={e => setUsername(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:border-amber-500 disabled:opacity-50"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.affiliates.emailLabel} *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.affiliates.phoneLabel}
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    placeholder="+998901234567"
                    className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.affiliates.refCodeLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={referralCode}
                    onChange={e => setReferralCode(e.target.value.toUpperCase())}
                    placeholder="ALI01"
                    className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-amber-700 dark:text-amber-300 font-mono font-bold uppercase focus:outline-none focus:border-amber-500"
                  />
                  <p className="text-[10px] text-slate-500 dark:text-zinc-500 mt-1">{t.affiliates.refCodeHint}</p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.affiliates.passwordLabel} {!editingPartner && '*'}
                  </label>
                  <input
                    type="password"
                    required={!editingPartner}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder={editingPartner ? t.affiliates.passwordEditHint : '••••••'}
                    className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.affiliates.statusLabel}
                  </label>
                  <select
                    value={status}
                    onChange={e => setStatus(e.target.value === 'BLOCKED' ? 'BLOCKED' : 'ACTIVE')}
                    className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="ACTIVE">{t.affiliates.statusActive}</option>
                    <option value="BLOCKED">{t.affiliates.statusBlocked}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.affiliates.paymentDetailsLabel}
                  </label>
                  <input
                    type="text"
                    value={paymentDetails}
                    onChange={e => setPaymentDetails(e.target.value)}
                    placeholder={t.affiliates.paymentDetailsPlaceholder}
                    className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Individual Commission Override */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-amber-700 dark:text-amber-300">
                      {t.affiliates.overrideToggleLabel}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 leading-snug">
                      {t.affiliates.overrideToggleDesc}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={commissionOverrideEnabled}
                    onClick={() => setCommissionOverrideEnabled(prev => !prev)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
                      commissionOverrideEnabled ? 'bg-amber-500' : 'bg-slate-300 dark:bg-zinc-700'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        commissionOverrideEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {commissionOverrideEnabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-[#32343d]">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                        {t.affiliates.overrideModelLabel}
                      </label>
                      <select
                        value={customCommissionModel}
                        onChange={e =>
                          setCustomCommissionModel(e.target.value === 'CPS' ? 'CPS' : 'CPL')
                        }
                        className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                      >
                        <option value="CPL">CPL (so&apos;m)</option>
                        <option value="CPS">CPS (%)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                        {t.affiliates.overrideValueLabel}{' '}
                        ({customCommissionModel === 'CPS' ? '%' : t.common.currency})
                      </label>
                      <input
                        type="number"
                        min="0"
                        max={customCommissionModel === 'CPS' ? '100' : undefined}
                        step={customCommissionModel === 'CPS' ? '0.5' : '1000'}
                        value={customCommissionValue}
                        onChange={e => setCustomCommissionValue(e.target.value)}
                        className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-amber-700 dark:text-amber-300 font-bold tabular-nums focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                  {t.affiliates.notesLabel}
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-[#2e2f36]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-xs font-semibold text-slate-700 dark:text-zinc-300 cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-black text-black disabled:opacity-50 cursor-pointer"
                >
                  {isSaving ? t.common.saving : t.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Approve / Reject Payout Confirmation Modal */}
      {payoutActionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {payoutActionModal.action === 'APPROVED'
                ? t.affiliates.payoutModalApproveTitle
                : t.affiliates.payoutModalRejectTitle}
            </h3>

            <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-zinc-400">{t.affiliates.payoutColPartner}:</span>
                <span className="font-bold text-slate-900 dark:text-white">{payoutActionModal.payout.affiliateName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-zinc-400">{t.affiliates.payoutColAmount}:</span>
                <span className="font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {payoutActionModal.payout.amount.toLocaleString(dateLocale)} {t.common.currency}
                </span>
              </div>
              <div className="pt-1.5 border-t border-slate-200 dark:border-[#32343d]">
                <span className="text-slate-500 dark:text-zinc-400 block mb-0.5">{t.affiliates.payoutColDetails}:</span>
                <span className="font-mono text-slate-800 dark:text-zinc-200 break-all">
                  {payoutActionModal.payout.paymentDetails}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                {t.affiliates.payoutNoteLabel}
              </label>
              <input
                type="text"
                value={payoutAdminNote}
                onChange={e => setPayoutAdminNote(e.target.value)}
                placeholder={t.affiliates.payoutNotePlaceholder}
                className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayoutActionModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-xs font-semibold text-slate-700 dark:text-zinc-300 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={isProcessingPayout}
                onClick={handleConfirmPayoutAction}
                className={`px-4 py-2 rounded-xl text-xs font-bold text-white disabled:opacity-50 cursor-pointer ${
                  payoutActionModal.action === 'APPROVED'
                    ? 'bg-emerald-600 hover:bg-emerald-500'
                    : 'bg-red-600 hover:bg-red-500'
                }`}
              >
                {isProcessingPayout
                  ? t.common.saving
                  : payoutActionModal.action === 'APPROVED'
                  ? t.affiliates.payoutApproveBtn
                  : t.affiliates.payoutRejectBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Approve Partner Application Modal */}
      {approveModalApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-[#2e2f36]">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>{t.affiliates.appApproveModalTitle}</span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                  {t.affiliates.appApproveModalSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setApproveModalApp(null)}
                className="p-1.5 rounded-xl text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#222227] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {appModalError && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-500/40 text-xs text-red-800 dark:text-red-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                <span>{appModalError}</span>
              </div>
            )}

            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] text-xs space-y-1">
              <div className="font-bold text-slate-900 dark:text-white">{approveModalApp.fullName}</div>
              <div className="text-[11px] text-slate-500 dark:text-zinc-400 font-mono">
                {approveModalApp.phone} · {approveModalApp.email}
                {approveModalApp.telegram ? ` · ${approveModalApp.telegram}` : ''}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-zinc-300 pt-1">
                {approveModalApp.trafficSources}
              </div>
            </div>

            <form onSubmit={handleConfirmApproveApp} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.affiliates.usernameLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={approveUsername}
                    onChange={e => setApproveUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                    className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.affiliates.refCodeLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={approveRefCode}
                    onChange={e => setApproveRefCode(e.target.value.toUpperCase())}
                    className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-amber-700 dark:text-amber-300 font-mono font-bold uppercase focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                  {t.affiliates.appApprovePasswordLabel}
                </label>
                <input
                  type="text"
                  value={approvePassword}
                  onChange={e => setApprovePassword(e.target.value)}
                  placeholder={t.affiliates.appApprovePasswordPlaceholder}
                  className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                  {t.affiliates.appApproveAdminNoteLabel}
                </label>
                <input
                  type="text"
                  value={approveAdminNote}
                  onChange={e => setApproveAdminNote(e.target.value)}
                  placeholder={t.affiliates.appApproveAdminNotePlaceholder}
                  className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-[#2e2f36]">
                <button
                  type="button"
                  onClick={() => setApproveModalApp(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-xs font-semibold text-slate-700 dark:text-zinc-300 cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isProcessingApp}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-black text-white disabled:opacity-50 cursor-pointer"
                >
                  {isProcessingApp ? t.common.saving : t.affiliates.appApproveConfirmBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reject Partner Application Modal */}
      {rejectModalApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-[#2e2f36]">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <XCircle className="w-4 h-4 text-red-600 dark:text-red-400" />
                <span>{t.affiliates.appRejectModalTitle}</span>
              </h3>
              <button
                type="button"
                onClick={() => setRejectModalApp(null)}
                className="p-1.5 rounded-xl text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#222227] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {appModalError && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-500/40 text-xs text-red-800 dark:text-red-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                <span>{appModalError}</span>
              </div>
            )}

            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] text-xs">
              <div className="font-bold text-slate-900 dark:text-white">{rejectModalApp.fullName}</div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">
                @{rejectModalApp.username} · {rejectModalApp.phone}
              </div>
            </div>

            <form onSubmit={handleConfirmRejectApp} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                  {t.affiliates.appRejectReasonLabel}
                </label>
                <textarea
                  rows={3}
                  value={rejectReason}
                  onChange={e => setRejectReason(e.target.value)}
                  placeholder={t.affiliates.appRejectReasonPlaceholder}
                  className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectModalApp(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-xs font-semibold text-slate-700 dark:text-zinc-300 cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isProcessingApp}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
                >
                  {isProcessingApp ? t.common.saving : t.affiliates.appRejectConfirmBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* One-Time Issued Credentials Modal after Application Approval */}
      {issuedCredentials && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  {t.affiliates.appCredentialsTitle}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                  {issuedCredentials.fullName}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
              {t.affiliates.appCredentialsSubtitle}
            </p>

            <div className="bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] rounded-2xl p-4 text-xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-zinc-400">Login:</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">{issuedCredentials.username}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-zinc-400">{t.affiliates.appCredentialsTempPassLabel}</span>
                <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 select-all">
                  {issuedCredentials.tempPassword}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-zinc-400">{t.affiliates.colRefCode}:</span>
                <span className="font-mono font-bold text-amber-700 dark:text-amber-300">{issuedCredentials.referralCode}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleCopyIssuedCredentials}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedCredentials ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCredentials ? t.affiliates.appCredentialsCopiedBtn : t.affiliates.appCredentialsCopyAllBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => setIssuedCredentials(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-xs font-semibold text-slate-700 dark:text-zinc-300 cursor-pointer"
              >
                {t.common.close}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Partner Confirmation Modal */}
      {partnerToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#1c1c20] border border-red-200 dark:border-red-500/40 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-red-600 dark:text-red-400 flex items-center gap-2">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <span>{t.affiliates.deleteModalTitle}</span>
              </h3>
              <button
                type="button"
                onClick={() => setPartnerToDelete(null)}
                className="p-1.5 rounded-xl text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#222227] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {deletePartnerError && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-500/40 text-xs text-red-700 dark:text-red-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{deletePartnerError}</span>
              </div>
            )}

            <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
              {t.affiliates.deleteModalDescPrefix}{' '}
              <b className="text-slate-900 dark:text-white">
                {partnerToDelete.fullName} (@{partnerToDelete.username}, {partnerToDelete.referralCode})
              </b>{' '}
              {t.affiliates.deleteModalDescSuffix}
            </p>

            {((partnerToDelete.stats?.totalLeads || 0) > 0 ||
              (partnerToDelete.stats?.streamsCount || 0) > 0 ||
              (partnerToDelete.stats?.holdBalance || 0) > 0 ||
              (partnerToDelete.stats?.availableBalance || 0) > 0) && (
              <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/35 text-xs space-y-1.5">
                <div className="font-bold text-amber-800 dark:text-amber-300">
                  {t.affiliates.deleteWarningLinkedPrefix}
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-700 dark:text-zinc-200 tabular-nums">
                  <div>
                    <span className="text-slate-500 dark:text-zinc-400">{t.affiliates.deleteWarningStreamsLabel} </span>
                    <span className="font-bold">{partnerToDelete.stats?.streamsCount || 0}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-zinc-400">{t.affiliates.deleteWarningLeadsLabel} </span>
                    <span className="font-bold">{partnerToDelete.stats?.totalLeads || 0}</span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-slate-500 dark:text-zinc-400">{t.affiliates.deleteWarningBalanceLabel} </span>
                    <span className="font-bold text-amber-700 dark:text-amber-300">
                      {(partnerToDelete.stats?.holdBalance || 0).toLocaleString(dateLocale)} /{' '}
                      {(partnerToDelete.stats?.availableBalance || 0).toLocaleString(dateLocale)} {t.common.currency}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
              {t.affiliates.deletePreserveNote}
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPartnerToDelete(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-xs font-semibold text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-[#32343d] cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={isDeletingPartner}
                onClick={handleConfirmDeletePartner}
                className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
              >
                {isDeletingPartner ? t.common.deleting : t.affiliates.deleteBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
