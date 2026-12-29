import React, { useEffect, useState } from 'react';
import type { VenueSummary } from '../types';
import Modal from './Modal';
import { PlusIcon, TrashIcon } from './icons';

interface SuperAdminPanelProps {
  token: string;
  onLogout: () => void;
  onOpenVenue: (slug: string) => void;
}

const CURRENCIES = ['₽', 'BYN', 'AED', '$', '€', '₸'];

export default function SuperAdminPanel({
  token,
  onLogout,
  onOpenVenue,
}: SuperAdminPanelProps) {
  const [venues, setVenues] = useState<VenueSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [credentialsModal, setCredentialsModal] = useState<{
    name: string;
    slug: string;
    managerKey: string;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  const fetchVenues = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/admin/venues', { headers: authHeaders });
      if (!res.ok) throw new Error('Не удалось загрузить список заведений');
      const data = await res.json();
      setVenues(data.venues || []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVenues();
  }, []);

  const handleCreateVenue = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const name = (form.elements.namedItem('name') as HTMLInputElement).value.trim();
    const slug = (form.elements.namedItem('slug') as HTMLInputElement).value.trim();
    const currency = (form.elements.namedItem('currency') as HTMLSelectElement).value;
    const plan = (form.elements.namedItem('plan') as HTMLSelectElement).value;
    const days = Number((form.elements.namedItem('days') as HTMLSelectElement).value);
    const managerKey = (form.elements.namedItem('managerKey') as HTMLInputElement).value.trim();

    const res = await fetch('/api/admin/venues', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        name,
        slug: slug || undefined,
        currency,
        plan,
        days,
        managerKey: managerKey || undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.message || 'Ошибка создания заведения');
      return;
    }
    setCreateOpen(false);
    setCredentialsModal({
      name: data.venue.name,
      slug: data.venue.slug,
      managerKey: data.managerKey,
    });
    fetchVenues();
  };

  const handleUpdateVenue = async (slug: string, payload: Record<string, unknown>, venueName?: string) => {
    const res = await fetch(`/api/admin/venues/${slug}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify(payload),
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.newManagerKey && venueName) {
      setCredentialsModal({
        name: venueName,
        slug,
        managerKey: data.newManagerKey,
      });
    }
    fetchVenues();
  };

  const handleDeleteVenue = async (slug: string, name: string) => {
    if (!window.confirm(`Удалить заведение «${name}» и все его данные?`)) return;
    const res = await fetch(`/api/admin/venues/${slug}`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    if (res.ok) fetchVenues();
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 1500);
  };

  const activeCount = venues.filter((v) => v.status === 'active' && !v.isExpired).length;
  const suspendedOrExpired = venues.length - activeCount;

  const getVenueUrl = (slug: string) => `${window.location.origin}/?venue=${slug}`;

  return (
    <div className="min-h-screen bg-gray-900 text-gray-100 p-4 sm:p-6">
      <div className="max-w-6xl mx-auto">
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-gray-800">
          <div>
            <span className="inline-block text-xs font-semibold uppercase tracking-wider bg-purple-600/20 text-purple-300 px-2.5 py-1 rounded-full mb-2">
              SaaS Owner Dashboard
            </span>
            <h1 className="text-2xl sm:text-3xl font-bold text-white">Управление заведениями</h1>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => setCreateOpen(true)}
              className="flex items-center bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2.5 px-4 rounded-lg transition-colors"
            >
              <PlusIcon className="w-5 h-5 mr-2" />
              Выдать доступ (Новое заведение)
            </button>
            <button
              onClick={onLogout}
              className="bg-gray-700 hover:bg-gray-600 text-white font-semibold py-2.5 px-4 rounded-lg transition-colors"
            >
              Выйти
            </button>
          </div>
        </header>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 my-6">
          <div className="bg-gray-800 border border-gray-700 rounded-xl p-4">
            <p className="text-sm text-gray-400">Всего заведений</p>
            <p className="text-3xl font-bold text-white mt-1">{venues.length}</p>
          </div>
          <div className="bg-gray-800 border border-gray-700 rounded-xl p-4">
            <p className="text-sm text-gray-400">Активные подписки</p>
            <p className="text-3xl font-bold text-green-400 mt-1">{activeCount}</p>
          </div>
          <div className="bg-gray-800 border border-gray-700 rounded-xl p-4">
            <p className="text-sm text-gray-400">Приостановлены / истекли</p>
            <p className="text-3xl font-bold text-amber-400 mt-1">{suspendedOrExpired}</p>
          </div>
        </div>

        {error && (
          <div className="bg-red-900/40 border border-red-700 text-red-200 px-4 py-3 rounded-lg mb-4">
            {error}
          </div>
        )}

        {loading ? (
          <p className="text-gray-400 text-center py-12">Загрузка заведений...</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {venues.map((v) => {
              const daysLeft = Math.ceil((v.expiresAt - Date.now()) / (24 * 60 * 60 * 1000));
              const isHealthy = v.status === 'active' && !v.isExpired;
              return (
                <div
                  key={v.slug}
                  className="bg-gray-800 border border-gray-700 rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-xl font-bold text-white">{v.name}</h3>
                        <p className="text-xs text-gray-400 font-mono mt-0.5">
                          /?venue={v.slug} · {v.currency}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                            v.plan === 'pro'
                              ? 'bg-purple-600/30 text-purple-300'
                              : 'bg-blue-600/30 text-blue-300'
                          }`}
                        >
                          {v.plan.toUpperCase()}
                        </span>
                        <span
                          className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                            isHealthy
                              ? 'bg-green-600/30 text-green-300'
                              : 'bg-red-600/30 text-red-300'
                          }`}
                        >
                          {v.status === 'suspended'
                            ? 'Приостановлен'
                            : v.isExpired
                            ? 'Истёк'
                            : `Активен (${daysLeft} дн.)`}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 mt-4 text-center bg-gray-900/60 rounded-lg p-3">
                      <div>
                        <p className="text-xs text-gray-400">Смена</p>
                        <p className={`font-semibold text-sm ${v.stats.shiftActive ? 'text-green-400' : 'text-gray-500'}`}>
                          {v.stats.shiftActive ? 'Идёт' : 'Закрыта'}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-400">Столов</p>
                        <p className="font-semibold text-sm text-white">{v.stats.activeTables}</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-400">Выручка</p>
                        <p className="font-semibold text-sm text-white">
                          {v.stats.totalRevenue.toFixed(0)} {v.currency}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-gray-700/70">
                    <button
                      onClick={() => onOpenVenue(v.slug)}
                      className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-3 py-2 rounded-lg"
                    >
                      Открыть POS
                    </button>
                    <button
                      onClick={() => copyText(getVenueUrl(v.slug), `url-${v.slug}`)}
                      className="bg-gray-700 hover:bg-gray-600 text-gray-100 text-xs font-semibold px-3 py-2 rounded-lg"
                    >
                      {copiedField === `url-${v.slug}` ? 'Скопировано!' : 'Ссылка'}
                    </button>
                    <button
                      onClick={() =>
                        handleUpdateVenue(v.slug, { extendDays: 30, plan: 'pro', status: 'active' })
                      }
                      className="bg-green-700 hover:bg-green-600 text-white text-xs font-semibold px-3 py-2 rounded-lg"
                    >
                      +30 дн.
                    </button>
                    <button
                      onClick={() =>
                        handleUpdateVenue(v.slug, {
                          status: v.status === 'active' ? 'suspended' : 'active',
                        })
                      }
                      className="bg-amber-700 hover:bg-amber-600 text-white text-xs font-semibold px-3 py-2 rounded-lg"
                    >
                      {v.status === 'active' ? 'Пауза' : 'Включить'}
                    </button>
                    <button
                      onClick={() =>
                        handleUpdateVenue(v.slug, { resetManagerKey: true }, v.name)
                      }
                      className="bg-gray-700 hover:bg-gray-600 text-gray-200 text-xs font-semibold px-3 py-2 rounded-lg"
                    >
                      Новый ключ
                    </button>
                    <button
                      onClick={() => handleDeleteVenue(v.slug, v.name)}
                      className="ml-auto text-red-400 hover:text-red-300 p-2"
                      title="Удалить заведение"
                    >
                      <TrashIcon className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Venue Modal */}
      <Modal title="Новое заведение" isOpen={createOpen} onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreateVenue} className="space-y-3">
          <div>
            <label className="block text-xs text-gray-400 mb-1">Название заведения</label>
            <input
              name="name"
              placeholder="Например: Кофейня Луна"
              className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2.5 text-white"
              required
              autoFocus
            />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1">Код ссылки (необязательно)</label>
            <input
              name="slug"
              placeholder="cafe-luna (создастся автоматически)"
              className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2.5 text-white font-mono text-sm"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs text-gray-400 mb-1">Валюта</label>
              <select name="currency" className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2.5 text-white">
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">Тариф</label>
              <select name="plan" className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2.5 text-white">
                <option value="pro">PRO</option>
                <option value="trial">TRIAL</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">Срок</label>
              <select name="days" defaultValue="30" className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2.5 text-white">
                <option value="7">7 дней</option>
                <option value="30">30 дней</option>
                <option value="90">90 дней</option>
                <option value="365">1 год</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1">Ключ менеджера (оставьте пустым для автогенерации)</label>
            <input
              name="managerKey"
              placeholder="Автогенерация"
              className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2.5 text-white font-mono text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-lg mt-2"
          >
            Создать и получить доступ
          </button>
        </form>
      </Modal>

      {/* Credentials Modal */}
      <Modal
        title="Доступ для клиента готов"
        isOpen={!!credentialsModal}
        onClose={() => setCredentialsModal(null)}
      >
        {credentialsModal && (
          <div className="space-y-4">
            <p className="text-sm text-gray-300">
              Передайте эти данные владельцу заведения <strong className="text-white">{credentialsModal.name}</strong>:
            </p>
            <div className="bg-gray-900 border border-gray-700 rounded-lg p-3">
              <p className="text-xs text-gray-400 mb-1">Ссылка на POS-систему</p>
              <div className="flex items-center justify-between gap-2">
                <code className="text-xs text-blue-300 break-all">
                  {getVenueUrl(credentialsModal.slug)}
                </code>
                <button
                  onClick={() => copyText(getVenueUrl(credentialsModal.slug), 'modal-url')}
                  className="shrink-0 bg-gray-700 hover:bg-gray-600 text-xs px-2.5 py-1.5 rounded"
                >
                  {copiedField === 'modal-url' ? '✓' : 'Копировать'}
                </button>
              </div>
            </div>
            <div className="bg-gray-900 border border-gray-700 rounded-lg p-3">
              <p className="text-xs text-gray-400 mb-1">Ключ менеджера (сохраните — показывается один раз)</p>
              <div className="flex items-center justify-between gap-2">
                <code className="text-base font-bold text-green-400">
                  {credentialsModal.managerKey}
                </code>
                <button
                  onClick={() => copyText(credentialsModal.managerKey, 'modal-key')}
                  className="shrink-0 bg-gray-700 hover:bg-gray-600 text-xs px-2.5 py-1.5 rounded"
                >
                  {copiedField === 'modal-key' ? '✓' : 'Копировать'}
                </button>
              </div>
            </div>
            <button
              onClick={() => setCredentialsModal(null)}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 rounded-lg"
            >
              Готово
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}
