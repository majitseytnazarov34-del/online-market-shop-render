import React, { useState, useEffect } from 'react';
import {
  Users,
  Plus,
  ShieldCheck,
  Lock,
  KeyRound,
  Check,
  X,
  Trash2,
  Edit2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { AdminUser } from '../../../types/index.ts';
import { apiRequest } from '../../../lib/api.ts';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';

interface PermissionItem {
  code: string;
  category: string;
  description: string;
}

export const AdminsView: React.FC = () => {
  const { t } = useLanguage();
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [permissionsCatalog, setPermissionsCatalog] = useState<PermissionItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedAdminForPerms, setSelectedAdminForPerms] = useState<AdminUser | null>(null);

  // New admin form state
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'ADMIN' | 'OPERATOR'>('ADMIN');
  const [selectedPermCodes, setSelectedPermCodes] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [adminToDelete, setAdminToDelete] = useState<AdminUser | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const showBanner = (type: 'success' | 'error', text: string) => {
    setStatusBanner({ type, text });
    setTimeout(() => setStatusBanner(null), 5000);
  };

  useEffect(() => {
    loadAdminsData();
  }, []);

  const loadAdminsData = async () => {
    setIsLoading(true);
    try {
      const [adminsRes, catalogRes] = await Promise.all([
        apiRequest<{ admins: AdminUser[] }>('/api/admins'),
        apiRequest<{ permissions: PermissionItem[] }>('/api/admins/permissions-catalog'),
      ]);
      setAdmins(adminsRes.admins || []);
      setPermissionsCatalog(catalogRes.permissions || []);
    } catch (err) {
      console.error('Failed to load admins:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setIsSubmitting(true);

    try {
      await apiRequest('/api/admins', {
        method: 'POST',
        body: JSON.stringify({
          username: newUsername.trim(),
          email: newEmail.trim(),
          fullName: newFullName.trim(),
          password: newPassword,
          role: newRole,
          permissions: selectedPermCodes,
        }),
      });

      setIsCreateOpen(false);
      setNewUsername('');
      setNewEmail('');
      setNewFullName('');
      setNewPassword('');
      setSelectedPermCodes([]);
      showBanner('success', t.admins.bannerCreated);
      loadAdminsData();
    } catch (err: any) {
      setFormError(err.message || t.admins.errCreate);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTogglePermission = (code: string) => {
    if (selectedPermCodes.includes(code)) {
      setSelectedPermCodes(selectedPermCodes.filter(c => c !== code));
    } else {
      setSelectedPermCodes([...selectedPermCodes, code]);
    }
  };

  const handleSaveAdminPermissions = async () => {
    if (!selectedAdminForPerms) return;
    try {
      await apiRequest(`/api/admins/${selectedAdminForPerms.id}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({ permissions: selectedPermCodes }),
      });
      setSelectedAdminForPerms(null);
      showBanner('success', t.admins.bannerPermsSaved);
      loadAdminsData();
    } catch (err: any) {
      showBanner('error', err.message || t.admins.errPermsSave);
    }
  };

  const confirmDeleteAdmin = async () => {
    if (!adminToDelete) return;
    setIsDeleting(true);
    try {
      await apiRequest(`/api/admins/${adminToDelete.id}`, { method: 'DELETE' });
      setAdminToDelete(null);
      showBanner('success', t.admins.bannerDeleted);
      loadAdminsData();
    } catch (err: any) {
      showBanner('error', err.message || t.admins.errDelete);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleToggleActive = async (admin: AdminUser) => {
    if (admin.role === 'SUPER_ADMIN') {
      showBanner('error', t.admins.errSuperAdminPause);
      return;
    }
    try {
      await apiRequest(`/api/admins/${admin.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !admin.isActive }),
      });
      loadAdminsData();
    } catch (err: any) {
      showBanner('error', err.message || t.admins.errToggle);
    }
  };

  // Group catalog by category
  const categories = Array.from(new Set(permissionsCatalog.map(p => p.category)));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 sm:p-5 shadow-xs dark:shadow-none">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{t.admins.title}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
            {t.admins.subtitle}
          </p>
        </div>

        <button
          onClick={() => {
            setSelectedPermCodes(permissionsCatalog.map(p => p.code).slice(0, 5));
            setIsCreateOpen(true);
          }}
          className="w-full sm:w-auto justify-center px-4 py-2.5 min-h-[42px] rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-extrabold text-xs tracking-wider shadow-md shadow-amber-500/20 active:scale-95 transition flex items-center gap-2 shrink-0"
        >
          <Plus className="w-4 h-4 text-black stroke-[3]" />
          <span>{t.admins.addNewBtn}</span>
        </button>
      </div>

      {statusBanner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center gap-2 ${
            statusBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-500/40 dark:text-emerald-200'
              : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-500/40 dark:text-red-200'
          }`}
        >
          {statusBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
          )}
          <span>{statusBanner.text}</span>
        </div>
      )}

      {/* Admins Table */}
      <div className="bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-2xl overflow-hidden shadow-xs dark:shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[700px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#2e2f36] text-slate-500 dark:text-zinc-400 font-semibold uppercase text-[10px] tracking-wider bg-slate-50 dark:bg-[#16171b]">
                <th className="py-3 px-4">{t.admins.colName}</th>
                <th className="py-3 px-4">{t.admins.colLoginEmail}</th>
                <th className="py-3 px-4">{t.admins.colRole}</th>
                <th className="py-3 px-4">{t.admins.colPermissions}</th>
                <th className="py-3 px-4">{t.admins.colStatus}</th>
                <th className="py-3 px-4 text-right">{t.admins.colActions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#2e2f36] text-slate-700 dark:text-zinc-300">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500 dark:text-zinc-400">
                    <div className="w-6 h-6 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                    <span>{t.common.loading}</span>
                  </td>
                </tr>
              ) : (
                admins.map(adm => (
                  <tr key={adm.id} className="hover:bg-slate-50 dark:hover:bg-[#222227] transition">
                    <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white">
                      <div className="flex items-center gap-2 whitespace-nowrap">
                        <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] flex items-center justify-center font-bold text-amber-600 dark:text-amber-400 text-xs shrink-0">
                          {adm.fullName[0]}
                        </div>
                        <div>
                          <div>{adm.fullName}</div>
                          <div className="text-[10px] text-slate-500 dark:text-zinc-500 font-mono">ID: #{adm.id}</div>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-mono text-slate-800 dark:text-zinc-200">{adm.username}</div>
                      <div className="text-[11px] text-slate-500 dark:text-zinc-400">{adm.email}</div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border ${
                        adm.role === 'SUPER_ADMIN'
                          ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
                          : adm.role === 'ADMIN'
                          ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30'
                          : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-[#222227] dark:text-zinc-300 dark:border-[#32343d]'
                      }`}>
                        {adm.role}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {adm.role === 'SUPER_ADMIN' ? (
                        <span className="text-amber-600 dark:text-amber-400 font-bold flex items-center gap-1 text-[11px]">
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                          <span>{t.admins.fullAccessLabel}</span>
                        </span>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                            {adm.permissions?.length || 0} {t.admins.permsCountSuffix}
                          </span>
                          <button
                            onClick={() => {
                              setSelectedAdminForPerms(adm);
                              setSelectedPermCodes(adm.permissions || []);
                            }}
                            className="text-[11px] text-amber-600 dark:text-amber-400 hover:underline font-bold"
                          >
                            {t.admins.changePermsBtn}
                          </button>
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {adm.role === 'SUPER_ADMIN' ? (
                        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">{t.admins.statusProtected}</span>
                      ) : (
                        <button
                          onClick={() => handleToggleActive(adm)}
                          className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border ${
                            adm.isActive
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                              : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30'
                          }`}
                        >
                          {adm.isActive ? t.admins.statusActive : t.admins.statusPaused}
                        </button>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {adm.role !== 'SUPER_ADMIN' && (
                        <button
                          onClick={() => setAdminToDelete(adm)}
                          className="p-2 rounded-lg bg-slate-100 hover:bg-red-50 text-red-600 hover:text-red-700 dark:bg-[#222227] dark:hover:bg-red-950 dark:text-red-400 dark:hover:text-red-300 transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Admin Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 dark:bg-black/80 backdrop-blur-md overflow-y-auto">
          <div className="relative w-full max-w-lg bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl p-4 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-[#2e2f36] mb-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.admins.createModalTitle}</h3>
              <button onClick={() => setIsCreateOpen(false)} className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#222227]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-500/40 text-red-800 dark:text-red-200 text-xs">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateAdmin} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-zinc-300 mb-1">{t.admins.fullNameLabel}</label>
                <input
                  type="text"
                  required
                  value={newFullName}
                  onChange={e => setNewFullName(e.target.value)}
                  placeholder={t.admins.fullNamePlaceholder}
                  className="w-full min-h-[44px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-zinc-300 mb-1">{t.admins.usernameLabel}</label>
                  <input
                    type="text"
                    required
                    value={newUsername}
                    onChange={e => setNewUsername(e.target.value)}
                    placeholder="manager1"
                    className="w-full min-h-[44px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-zinc-300 mb-1">{t.admins.emailLabel}</label>
                  <input
                    type="email"
                    required
                    value={newEmail}
                    onChange={e => setNewEmail(e.target.value)}
                    placeholder="manager@market.uz"
                    className="w-full min-h-[44px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-zinc-300 mb-1">{t.admins.passwordLabel}</label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[44px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-zinc-300 mb-1">{t.admins.roleLabel}</label>
                <select
                  value={newRole}
                  onChange={e => setNewRole(e.target.value as any)}
                  className="w-full min-h-[44px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                >
                  <option value="ADMIN">{t.admins.roleAdminOption}</option>
                  <option value="OPERATOR">{t.admins.roleOperatorOption}</option>
                </select>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-[#2e2f36] flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2.5 min-h-[42px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-slate-700 dark:text-zinc-300 font-semibold"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 min-h-[42px] rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-extrabold"
                >
                  {isSubmitting ? t.common.saving : t.common.create}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Permissions Config Checklist Drawer/Modal */}
      {selectedAdminForPerms && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 dark:bg-black/80 backdrop-blur-md overflow-y-auto">
          <div className="relative w-full max-w-2xl bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl p-4 sm:p-6 shadow-2xl flex flex-col max-h-[92vh]">
            <div className="flex items-start sm:items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-[#2e2f36] mb-4">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 dark:text-white break-words">
                  {t.admins.permsModalTitle} {selectedAdminForPerms.fullName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 font-mono">@{selectedAdminForPerms.username}</p>
              </div>
              <button onClick={() => setSelectedAdminForPerms(null)} className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#222227] shrink-0">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-5 pr-1 sm:pr-2">
              {categories.map(cat => {
                const catPerms = permissionsCatalog.filter(p => p.category === cat);
                return (
                  <div key={cat} className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-3.5 sm:p-4">
                    <h4 className="text-xs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider mb-3">
                      {cat}
                    </h4>
                    <div className="space-y-2">
                      {catPerms.map(p => {
                        const checked = selectedPermCodes.includes(p.code);
                        return (
                          <label
                            key={p.code}
                            className={`flex items-start gap-3 p-2.5 rounded-xl border cursor-pointer transition ${
                              checked
                                ? 'bg-amber-50 border-amber-300 text-slate-900 dark:bg-amber-500/15 dark:border-amber-500/40 dark:text-white'
                                : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300 dark:bg-[#1c1c20] dark:border-[#2e2f36] dark:text-zinc-400 dark:hover:border-zinc-600'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleTogglePermission(p.code)}
                              className="mt-0.5 rounded border-slate-300 dark:border-[#32343d] text-amber-500 focus:ring-amber-400"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-900 dark:text-white font-mono break-all">{p.code}</div>
                              <div className="text-[11px] text-slate-500 dark:text-zinc-400">{p.description}</div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-[#2e2f36] flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
              <span className="text-xs text-slate-500 dark:text-zinc-400">
                {t.admins.selectedPermsPrefix} <b className="text-amber-600 dark:text-amber-400 tabular-nums">{selectedPermCodes.length}</b> {t.admins.selectedPermsSuffix}
              </span>

              <div className="flex flex-wrap justify-end gap-2">
                <button
                  onClick={() => setSelectedAdminForPerms(null)}
                  className="px-4 py-2.5 min-h-[42px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-slate-700 dark:text-zinc-300 text-xs font-semibold"
                >
                  {t.common.cancel}
                </button>
                <button
                  onClick={handleSaveAdminPermissions}
                  className="px-5 py-2.5 min-h-[42px] rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-extrabold shadow-md shadow-amber-500/20"
                >
                  {t.admins.savePermsBtn}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Admin Confirmation Modal */}
      {adminToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#1c1c20] border border-red-200 dark:border-red-500/40 rounded-3xl p-5 sm:p-6 max-w-sm w-full shadow-2xl">
            <div className="flex items-center gap-2.5 text-red-600 dark:text-red-400 font-bold text-sm mb-2">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{t.admins.deleteModalTitle}</span>
            </div>
            <p className="text-xs text-slate-700 dark:text-zinc-300 leading-relaxed mb-5">
              {t.admins.deleteModalDescPrefix} <b>&quot;{adminToDelete.fullName}&quot;</b> ({adminToDelete.username}){t.admins.deleteModalDescSuffix}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdminToDelete(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-xs font-semibold text-slate-700 dark:text-zinc-300"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={confirmDeleteAdmin}
                className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-bold text-white disabled:opacity-50"
              >
                {isDeleting ? t.common.deleting : t.common.delete}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
