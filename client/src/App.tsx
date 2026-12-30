import React, { useState, useMemo, useEffect } from 'react';
import io from 'socket.io-client';
import type {
  Table,
  OrderItem,
  Discount,
  DiscountType,
  Category,
  Product,
  Role,
  CompletedOrder,
  ShiftHistoryEntry,
  VenueInfo,
  PaymentMethod,
} from './types';
import {
  MenuIcon,
  TableIcon,
  PlusIcon,
  BackIcon,
  CheckIcon,
  HistoryIcon,
  UserGroupIcon,
  TrashIcon,
  ClipboardListIcon,
} from './components/icons';
import Modal from './components/Modal';
import MenuPickerModal from './components/MenuPickerModal';
import SuperAdminPanel from './components/SuperAdminPanel';
import logo from './assets/logo.png';

const socket = io();
const CURRENCIES = ['₽', 'BYN', 'AED', '$', '€', '₸'];

const calculateTotal = (orderItems: OrderItem[], discount: Discount | null) => {
  const subtotal = orderItems.reduce(
    (acc, item) => acc + item.product.price * item.quantity,
    0
  );
  if (!discount) return { subtotal, total: subtotal, discountAmount: 0 };
  const discountAmount =
    discount.type === 'percentage'
      ? (subtotal * discount.value) / 100
      : discount.value;
  const total = Math.max(0, subtotal - discountAmount);
  return { subtotal, total, discountAmount };
};

function getInitialVenueFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get('venue')?.trim();
  return fromUrl || null;
}

export default function App() {
  // --- SaaS / Multi-Tenant state ---
  const [venueSlug, setVenueSlug] = useState<string | null>(getInitialVenueFromUrl);
  const [venueInfo, setVenueInfo] = useState<VenueInfo | null>(null);
  const [venueError, setVenueError] = useState<string | null>(null);
  const [loadingVenue, setLoadingVenue] = useState(false);

  const [superAdminToken, setSuperAdminToken] = useState<string | null>(null);
  const [adminLoginModalOpen, setAdminLoginModalOpen] = useState(false);
  const [adminLoginError, setAdminLoginError] = useState<string | null>(null);

  const [trialModalOpen, setTrialModalOpen] = useState(false);
  const [trialError, setTrialError] = useState<string | null>(null);
  const [trialCreated, setTrialCreated] = useState<{
    name: string;
    slug: string;
    managerKey: string;
  } | null>(null);

  // --- POS State ---
  const [shiftActive, setShiftActive] = useState(false);
  const [shiftStartTime, setShiftStartTime] = useState<number | null>(null);
  const [shiftDuration, setShiftDuration] = useState('00:00:00');
  const [shiftHistory, setShiftHistory] = useState<ShiftHistoryEntry[]>([]);

  const [currentUserRole, setCurrentUserRole] = useState<Role | null>(null);
  const [managerToken, setManagerToken] = useState<string | null>(null);
  const [currentWaiterName, setCurrentWaiterName] = useState<string | null>(null);
  const [activeWaiters, setActiveWaiters] = useState<string[]>([]);

  const [preShiftView, setPreShiftView] = useState<
    'role_selection' | 'waiter_login' | 'manager_login'
  >('role_selection');
  const [view, setView] = useState<
    'tables' | 'menu' | 'history' | 'waiters' | 'shift_history'
  >('tables');

  const [tables, setTables] = useState<Table[]>([]);
  const [menu, setMenu] = useState<Category[]>([]);
  const [orderHistory, setOrderHistory] = useState<CompletedOrder[]>([]);
  const [selectedTable, setSelectedTable] = useState<Table | null>(null);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [expandedShiftId, setExpandedShiftId] = useState<string | null>(null);
  const [expandedShiftOrderId, setExpandedShiftOrderId] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [preShiftManagerModalOpen, setPreShiftManagerModalOpen] = useState(false);

  // Modals
  const [startShiftModalOpen, setStartShiftModalOpen] = useState(false);
  const [endShiftKeyModalOpen, setEndShiftKeyModalOpen] = useState(false);
  const [addTableModalOpen, setAddTableModalOpen] = useState(false);
  const [addItemModalOpen, setAddItemModalOpen] = useState(false);
  const [discountModalOpen, setDiscountModalOpen] = useState(false);
  const [completeOrderModalOpen, setCompleteOrderModalOpen] = useState(false);
  const [addMenuModal, setAddMenuModal] = useState<{
    type: 'category' | 'subcategory' | 'product';
    parentId?: string;
  } | null>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState<{
    type: string;
    id: string;
    name: string;
  } | null>(null);
  const [managerKeyError, setManagerKeyError] = useState<string | null>(null);
  const [discountError, setDiscountError] = useState<string | null>(null);

  const currency = venueInfo?.currency || '₽';
  const apiBase = venueSlug ? `/api/v/${encodeURIComponent(venueSlug)}` : '';

  const selectVenue = (slug: string | null) => {
    setVenueSlug(slug);
    setVenueInfo(null);
    setVenueError(null);
    setCurrentUserRole(null);
    setManagerToken(null);
    setCurrentWaiterName(null);
    setSelectedTable(null);
    setPreShiftView('role_selection');
    const url = new URL(window.location.href);
    if (slug) {
      url.searchParams.set('venue', slug);
    } else {
      url.searchParams.delete('venue');
    }
    window.history.replaceState({}, '', url.toString());
  };

  // --- Load Venue Info + State + Socket Room ---
  useEffect(() => {
    if (!venueSlug) return;
    let cancelled = false;

    const loadVenue = async () => {
      setLoadingVenue(true);
      setVenueError(null);
      try {
        const infoRes = await fetch(`/api/venues/${encodeURIComponent(venueSlug)}/info`);
        if (!infoRes.ok) {
          const err = await infoRes.json().catch(() => ({}));
          if (!cancelled) setVenueError(err.message || 'Заведение не найдено');
          return;
        }
        const info: VenueInfo = await infoRes.json();
        if (cancelled) return;
        setVenueInfo(info);

        if (info.status !== 'active' || info.isExpired) {
          return;
        }

        const stateRes = await fetch(`/api/v/${encodeURIComponent(venueSlug)}/state`);
        if (stateRes.ok) {
          const data = await stateRes.json();
          if (!cancelled) {
            setShiftActive(data.shiftActive);
            setShiftStartTime(data.shiftStartTime);
            setTables(data.tables);
            setMenu(data.menu);
            setOrderHistory(data.orderHistory);
            setActiveWaiters(data.activeWaiters);
            setShiftHistory(data.shiftHistory);
          }
        }
        socket.emit('join_venue', venueSlug);
      } catch {
        if (!cancelled) setVenueError('Ошибка подключения к серверу');
      } finally {
        if (!cancelled) setLoadingVenue(false);
      }
    };

    loadVenue();

    const onStateUpdate = (data: {
      shiftActive: boolean;
      shiftStartTime: number | null;
      tables: Table[];
      menu: Category[];
      orderHistory: CompletedOrder[];
      activeWaiters: string[];
      shiftHistory: ShiftHistoryEntry[];
    }) => {
      setShiftActive(data.shiftActive);
      setShiftStartTime(data.shiftStartTime);
      setTables(data.tables);
      setMenu(data.menu);
      setOrderHistory(data.orderHistory);
      setActiveWaiters(data.activeWaiters);
      setShiftHistory(data.shiftHistory);
    };

    socket.on('state_update', onStateUpdate);
    return () => {
      cancelled = true;
      socket.off('state_update', onStateUpdate);
    };
  }, [venueSlug]);

  useEffect(() => {
    if (shiftActive && shiftStartTime) {
      const updateDuration = () => {
        const diff = Math.max(0, Date.now() - shiftStartTime);
        const hours = String(Math.floor(diff / 3600000)).padStart(2, '0');
        const minutes = String(Math.floor((diff % 3600000) / 60000)).padStart(2, '0');
        const seconds = String(Math.floor((diff % 60000) / 1000)).padStart(2, '0');
        setShiftDuration(`${hours}:${minutes}:${seconds}`);
      };
      updateDuration();
      const timer = setInterval(updateDuration, 1000);
      return () => clearInterval(timer);
    }
    setShiftDuration('00:00:00');
  }, [shiftActive, shiftStartTime]);

  // --- Super Admin Login & Trial Registration ---
  const handleSuperAdminLogin = async (key: string) => {
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminKey: key }),
      });
      const data = await res.json();
      if (res.ok && data.token) {
        setSuperAdminToken(data.token);
        setAdminLoginModalOpen(false);
        setAdminLoginError(null);
      } else {
        setAdminLoginError(data.message || 'Неверный ключ');
      }
    } catch {
      setAdminLoginError('Ошибка подключения');
    }
  };

  const handleRegisterTrial = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTrialError(null);
    const form = e.currentTarget;
    const name = (form.elements.namedItem('venueName') as HTMLInputElement).value.trim();
    const currencyVal = (form.elements.namedItem('venueCurrency') as HTMLSelectElement).value;
    const managerKey = (form.elements.namedItem('trialKey') as HTMLInputElement).value.trim();

    try {
      const res = await fetch('/api/venues/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          currency: currencyVal,
          managerKey: managerKey || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTrialError(data.message || 'Не удалось создать заведение');
        return;
      }
      setTrialModalOpen(false);
      setTrialCreated({
        name: data.venue.name,
        slug: data.venue.slug,
        managerKey: data.managerKey,
      });
    } catch {
      setTrialError('Ошибка подключения к серверу');
    }
  };

  // --- POS Action Handlers ---
  const handleConfirmStartShift = async () => {
    await fetch(`${apiBase}/shift/start`, { method: 'POST' });
    setStartShiftModalOpen(false);
    setCurrentUserRole(null);
    setPreShiftView('role_selection');
  };

  const handleConfirmEndShift = async (key: string) => {
    try {
      const res = await fetch(`${apiBase}/shift/end`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ managerKey: key, duration: shiftDuration }),
      });
      if (res.ok) {
        setEndShiftKeyModalOpen(false);
        setManagerKeyError(null);
        setCurrentUserRole(null);
        setManagerToken(null);
      } else {
        const errorData = await res.json();
        setManagerKeyError(errorData.message || 'Произошла ошибка');
      }
    } catch {
      setManagerKeyError('Ошибка сервера.');
    }
  };

  const handleSwitchUser = () => {
    setCurrentUserRole(null);
    setManagerToken(null);
    setCurrentWaiterName(null);
    setSelectedTable(null);
    setPreShiftView('role_selection');
  };

  const handleManagerLogin = async (key: string) => {
    try {
      const res = await fetch(`${apiBase}/auth/manager`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ managerKey: key }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setManagerKeyError(null);
        setManagerToken(data.token ?? null);
        setCurrentUserRole('manager');
        setPreShiftManagerModalOpen(false);
        setView(shiftActive ? 'waiters' : 'shift_history');
      } else {
        setManagerKeyError(data.message || 'Неверный ключ.');
      }
    } catch {
      setManagerKeyError('Ошибка подключения.');
    }
  };

  const handleWaiterLogin = async (name: string) => {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    await fetch(`${apiBase}/waiter/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: trimmedName }),
    });
    setCurrentUserRole('waiter');
    setCurrentWaiterName(trimmedName);
    setView('tables');
  };

  const handleAddTable = async (name: string) => {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    await fetch(`${apiBase}/tables`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: trimmedName }),
    });
    setAddTableModalOpen(false);
  };

  const handleDeleteEmptyTable = async (tableId: string) => {
    const res = await fetch(`${apiBase}/tables/${tableId}`, { method: 'DELETE' });
    if (res.ok && selectedTable?.id === tableId) {
      setSelectedTable(null);
    }
  };

  const handleUpdateOrder = async (tableId: string, orderItems: OrderItem[]) => {
    await fetch(`${apiBase}/tables/${tableId}/order`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderItems }),
    });
  };

  const handleAddItemToOrder = (product: Product) => {
    const currentTable = tables.find((t) => t.id === selectedTable?.id);
    if (!currentTable) return;
    const existingItem = currentTable.orderItems.find(
      (item) => item.product.id === product.id
    );
    const updatedOrderItems = existingItem
      ? currentTable.orderItems.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        )
      : [...currentTable.orderItems, { product, quantity: 1 }];
    handleUpdateOrder(currentTable.id, updatedOrderItems);
  };

  const handleRemoveItemFromOrder = (productId: string) => {
    const currentTable = tables.find((t) => t.id === selectedTable?.id);
    if (!currentTable) return;
    const updatedOrderItems = currentTable.orderItems.flatMap((item) => {
      if (item.product.id !== productId) return [item];
      return item.quantity > 1 ? [{ ...item, quantity: item.quantity - 1 }] : [];
    });
    handleUpdateOrder(currentTable.id, updatedOrderItems);
  };

  const handleApplyDiscount = async (type: DiscountType, value: number) => {
    if (!selectedTable) return;
    if (type === 'fixed' && value > tableTotal.subtotal) {
      setDiscountError(
        `Скидка не может быть больше суммы заказа (${tableTotal.subtotal} ${currency})`
      );
      return;
    }
    if (type === 'percentage' && value > 100) {
      setDiscountError('Процентная скидка не может быть больше 100%');
      return;
    }
    setDiscountError(null);
    try {
      const res = await fetch(`${apiBase}/tables/${selectedTable.id}/discount`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, value }),
      });
      if (!res.ok) {
        const errorData = await res.json();
        setDiscountError(errorData.message || 'Произошла ошибка на сервере');
      } else {
        setDiscountModalOpen(false);
      }
    } catch {
      setDiscountError('Ошибка подключения к серверу.');
    }
  };

  const handleRemoveDiscount = async () => {
    if (!selectedTable) return;
    await fetch(`${apiBase}/tables/${selectedTable.id}/discount`, {
      method: 'DELETE',
    });
  };

  const handleCompleteOrder = async () => {
    if (!selectedTable || !currentWaiterName) return;
    await fetch(`${apiBase}/orders/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tableId: selectedTable.id,
        waiterName: currentWaiterName,
        paymentMethod,
      }),
    });
    setSelectedTable(null);
    setCompleteOrderModalOpen(false);
    setPaymentMethod('cash');
  };

  const handleAddMenuItem = async (name: string, price?: number) => {
    if (!addMenuModal) return;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (managerToken) headers.Authorization = `Bearer ${managerToken}`;
    await fetch(`${apiBase}/menu`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...addMenuModal, name, price }),
    });
    setAddMenuModal(null);
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmation) return;
    const { type, id } = deleteConfirmation;
    let url = '';
    if (['category', 'subcategory', 'product'].includes(type)) {
      url = `${apiBase}/menu/${type}/${id}`;
    } else if (type === 'shift') {
      url = `${apiBase}/shift/${id}`;
    }
    if (url) {
      const headers: Record<string, string> = {};
      if (managerToken) headers.Authorization = `Bearer ${managerToken}`;
      await fetch(url, { method: 'DELETE', headers });
    }
    setDeleteConfirmation(null);
  };

  // --- Memoized values ---
  const currentSelectedTable = useMemo(
    () => tables.find((t) => t.id === selectedTable?.id) || null,
    [tables, selectedTable]
  );

  const tableTotal = useMemo(() => {
    if (!currentSelectedTable) return { subtotal: 0, total: 0, discountAmount: 0 };
    return calculateTotal(currentSelectedTable.orderItems, currentSelectedTable.discount);
  }, [currentSelectedTable]);

  const waiterStats = useMemo(() => {
    const stats: Record<string, number> = {};
    orderHistory.forEach((order) => {
      if (order.waiterName) {
        stats[order.waiterName] = (stats[order.waiterName] || 0) + 1;
      }
    });
    return stats;
  }, [orderHistory]);

  const currentShiftRevenue = useMemo(
    () => orderHistory.reduce((acc, o) => acc + o.total, 0),
    [orderHistory]
  );

  // --- Super Admin View ---
  if (superAdminToken) {
    return (
      <SuperAdminPanel
        token={superAdminToken}
        onLogout={() => setSuperAdminToken(null)}
        onOpenVenue={(slug) => {
          setSuperAdminToken(null);
          selectVenue(slug);
        }}
      />
    );
  }

  // --- SaaS Landing / Venue Picker ---
  if (!venueSlug || venueError) {
    return (
      <div className="min-h-screen bg-gray-900 text-gray-100 flex flex-col justify-center items-center p-4">
        <div className="w-full max-w-md bg-gray-800 border border-gray-700 rounded-2xl p-6 sm:p-8 shadow-2xl">
          <div className="text-center mb-6">
            <img src={logo} alt="Waiter POS" className="w-16 h-16 mx-auto mb-3 rounded-xl" />
            <h1 className="text-2xl sm:text-3xl font-bold text-white">Waiter&apos;s Assistant POS</h1>
            <p className="text-sm text-gray-400 mt-1">
              Облачная POS-система для кафе и ресторанов
            </p>
          </div>

          {venueError && (
            <div className="bg-red-900/40 border border-red-700 text-red-200 text-sm px-4 py-3 rounded-lg mb-4">
              {venueError}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const slugVal = (
                e.currentTarget.elements.namedItem('venueCode') as HTMLInputElement
              ).value
                .trim()
                .toLowerCase();
              if (slugVal) selectVenue(slugVal);
            }}
            className="space-y-3"
          >
            <label className="block text-xs font-semibold uppercase tracking-wider text-gray-400">
              Код вашего заведения
            </label>
            <input
              type="text"
              name="venueCode"
              defaultValue={venueSlug || ''}
              placeholder="Например: demo или cafe-luna"
              className="w-full bg-gray-900 border border-gray-600 rounded-xl p-3 text-white font-mono"
              required
            />
            <button
              type="submit"
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-xl transition-colors"
            >
              Войти в заведение
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-4">
            <button
              onClick={() => selectVenue('demo')}
              className="bg-gray-700 hover:bg-gray-600 text-white text-sm font-semibold py-2.5 px-3 rounded-xl transition-colors"
            >
              Открыть Демо-кафе
            </button>
            <button
              onClick={() => {
                setTrialError(null);
                setTrialModalOpen(true);
              }}
              className="bg-green-600/20 hover:bg-green-600/30 border border-green-600/50 text-green-300 text-sm font-semibold py-2.5 px-3 rounded-xl transition-colors"
            >
              7 дней бесплатно
            </button>
          </div>

          <div className="mt-6 pt-5 border-t border-gray-700 text-center">
            <button
              onClick={() => {
                setAdminLoginError(null);
                setAdminLoginModalOpen(true);
              }}
              className="text-xs text-gray-400 hover:text-purple-300 transition-colors"
            >
              Панель владельца платформы (Super Admin) →
            </button>
          </div>
        </div>

        {/* Super Admin Login Modal */}
        <Modal
          title="Вход Супер-Админа"
          isOpen={adminLoginModalOpen}
          onClose={() => setAdminLoginModalOpen(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const k = (
                e.currentTarget.elements.namedItem('adminKey') as HTMLInputElement
              ).value;
              handleSuperAdminLogin(k);
            }}
            className="space-y-3"
          >
            <p className="text-sm text-gray-400">
              Введите мастер-ключ владельца SaaS-платформы для управления клиентами и подписками.
            </p>
            <input
              type="password"
              name="adminKey"
              placeholder="Мастер-ключ (по умолчанию: admin-master-key)"
              className="w-full bg-gray-700 border border-gray-600 rounded-lg p-3 text-white"
              required
              autoFocus
            />
            {adminLoginError && <p className="text-red-400 text-sm">{adminLoginError}</p>}
            <button
              type="submit"
              className="w-full bg-purple-600 hover:bg-purple-700 text-white font-bold py-3 rounded-lg"
            >
              Войти в панель
            </button>
          </form>
        </Modal>

        {/* Self-Serve 7-Day Trial Modal */}
        <Modal
          title="Запустить своё заведение (7 дней бесплатно)"
          isOpen={trialModalOpen}
          onClose={() => setTrialModalOpen(false)}
        >
          <form onSubmit={handleRegisterTrial} className="space-y-3">
            <div>
              <label className="block text-xs text-gray-400 mb-1">Название заведения</label>
              <input
                name="venueName"
                placeholder="Например: Кофейня Арома"
                className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2.5 text-white"
                required
                autoFocus
              />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">Валюта</label>
              <select
                name="venueCurrency"
                className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2.5 text-white"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">
                Придумайте ключ менеджера (или оставьте пустым)
              </label>
              <input
                name="trialKey"
                placeholder="Автогенерация"
                className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2.5 text-white font-mono text-sm"
              />
            </div>
            {trialError && <p className="text-red-400 text-sm">{trialError}</p>}
            <button
              type="submit"
              className="w-full bg-green-600 hover:bg-green-700 text-white font-bold py-3 rounded-lg"
            >
              Создать рабочее пространство
            </button>
          </form>
        </Modal>

        {/* Trial Created Modal */}
        <Modal
          title="Заведение создано!"
          isOpen={!!trialCreated}
          onClose={() => setTrialCreated(null)}
        >
          {trialCreated && (
            <div className="space-y-4">
              <p className="text-sm text-gray-300">
                Ваше пространство <strong className="text-white">{trialCreated.name}</strong> активно на 7 дней. Сохраните ключ менеджера:
              </p>
              <div className="bg-gray-900 border border-gray-700 rounded-lg p-3 space-y-2">
                <div>
                  <p className="text-xs text-gray-400">Код заведения</p>
                  <p className="font-mono text-blue-300">{trialCreated.slug}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-400">Ключ менеджера</p>
                  <p className="font-mono text-lg font-bold text-green-400">
                    {trialCreated.managerKey}
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  const slug = trialCreated.slug;
                  setTrialCreated(null);
                  selectVenue(slug);
                }}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-lg"
              >
                Перейти в POS-систему →
              </button>
            </div>
          )}
        </Modal>
      </div>
    );
  }

  if (loadingVenue || !venueInfo) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center text-gray-400">
        Загрузка заведения...
      </div>
    );
  }

  // --- Suspended / Expired Screen ---
  if (venueInfo.status !== 'active' || venueInfo.isExpired) {
    return (
      <div className="min-h-screen bg-gray-900 text-gray-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-gray-800 border border-red-700/60 rounded-2xl p-6 text-center space-y-4">
          <h1 className="text-2xl font-bold text-white">{venueInfo.name}</h1>
          <p className="text-red-300">
            {venueInfo.status === 'suspended'
              ? 'Доступ к заведению временно приостановлен администратором.'
              : 'Срок действия подписки истёк. Продлите доступ, чтобы продолжить работу.'}
          </p>
          <p className="text-xs text-gray-400">
            Дата окончания: {new Date(venueInfo.expiresAt).toLocaleDateString()}
          </p>
          <button
            onClick={() => selectVenue(null)}
            className="w-full bg-gray-700 hover:bg-gray-600 text-white font-semibold py-2.5 rounded-xl"
          >
            Выбрать другое заведение
          </button>
        </div>
      </div>
    );
  }

  // --- Waiter App View (Mobile + Tablet + Desktop) ---
  const renderWaiterApp = () => (
    <div className="min-h-screen flex flex-col md:flex-row bg-gray-900 text-gray-200 pb-20 md:pb-0">
      <aside className="hidden md:flex md:w-64 bg-gray-900 border-r border-gray-800 p-4 flex-col">
        <div className="mb-6">
          <p className="text-xs text-blue-400 font-semibold uppercase tracking-wider">
            {venueInfo.name}
          </p>
          <h1 className="text-2xl font-bold text-white mt-1">{currentWaiterName}</h1>
          <p className="text-xs text-gray-400">Официант · {shiftDuration}</p>
        </div>
        <nav className="flex flex-col space-y-2">
          <button
            onClick={() => {
              setView('tables');
              setSelectedTable(null);
            }}
            className={`flex items-center p-3 rounded-xl transition-colors ${
              view === 'tables' ? 'bg-blue-600 text-white' : 'hover:bg-gray-800'
            }`}
          >
            <TableIcon className="h-5 w-5" />
            <span className="ml-3 font-medium">Столы ({tables.length})</span>
          </button>
        </nav>
        <div className="mt-auto space-y-2">
          <button
            onClick={handleSwitchUser}
            className="w-full bg-gray-700 hover:bg-gray-600 text-white font-semibold py-2.5 px-4 rounded-xl transition-colors"
          >
            Сменить пользователя
          </button>
          <button
            onClick={() => selectVenue(null)}
            className="w-full text-xs text-gray-400 hover:text-white py-1.5"
          >
            Сменить заведение
          </button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="md:hidden sticky top-0 z-20 bg-gray-800/95 backdrop-blur border-b border-gray-700 px-4 py-3 flex items-center justify-between">
        <div>
          <p className="text-xs text-blue-400 font-semibold">{venueInfo.name}</p>
          <p className="font-bold text-white text-sm">{currentWaiterName} · {shiftDuration}</p>
        </div>
        <button
          onClick={handleSwitchUser}
          className="text-xs bg-gray-700 px-3 py-1.5 rounded-lg text-gray-200"
        >
          Выйти
        </button>
      </header>

      <main className="flex-1 p-4 sm:p-6 overflow-y-auto">
        {currentSelectedTable ? (
          <div className="max-w-3xl mx-auto">
            <button
              onClick={() => setSelectedTable(null)}
              className="flex items-center text-blue-400 hover:text-blue-300 mb-4 py-1"
            >
              <BackIcon className="w-5 h-5 mr-1.5" />
              Назад к столам
            </button>
            <div className="bg-gray-800 border border-gray-700 rounded-2xl p-4 sm:p-6">
              <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
                <h2 className="text-2xl sm:text-3xl font-bold">
                  Стол: {currentSelectedTable.name}
                </h2>
                <button
                  onClick={() => setAddItemModalOpen(true)}
                  className="flex items-center bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-4 rounded-xl"
                >
                  <PlusIcon className="w-5 h-5 mr-1.5" />
                  Добавить товар
                </button>
              </div>
              <div className="space-y-2 mb-6">
                {currentSelectedTable.orderItems.length === 0 ? (
                  <p className="text-gray-400 py-4 text-center">В заказе пока нет товаров.</p>
                ) : (
                  currentSelectedTable.orderItems.map((item) => (
                    <div
                      key={item.product.id}
                      className="flex justify-between items-center bg-gray-700/80 p-3 rounded-xl gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold truncate">{item.product.name}</p>
                        <p className="text-xs text-gray-400">
                          {item.product.price} {currency} / шт.
                        </p>
                      </div>
                      <div className="flex items-center space-x-3 shrink-0">
                        <p className="font-bold text-right">
                          {item.product.price * item.quantity} {currency}
                        </p>
                        <div className="flex items-center bg-gray-800 rounded-lg p-0.5">
                          <button
                            onClick={() => handleRemoveItemFromOrder(item.product.id)}
                            className="text-gray-300 hover:text-white w-8 h-8 flex items-center justify-center rounded-md hover:bg-gray-600"
                          >
                            −
                          </button>
                          <span className="font-mono text-base w-7 text-center select-none">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => handleAddItemToOrder(item.product)}
                            className="text-gray-300 hover:text-white w-8 h-8 flex items-center justify-center rounded-md hover:bg-gray-600"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="border-t border-gray-700 pt-4 space-y-1">
                <div className="flex justify-between text-base">
                  <span className="text-gray-400">Подытог:</span>
                  <span>
                    {tableTotal.subtotal} {currency}
                  </span>
                </div>
                {currentSelectedTable.discount && (
                  <div className="flex justify-between items-center text-base text-yellow-400">
                    <span>
                      Скидка (
                      {currentSelectedTable.discount.type === 'percentage'
                        ? `${currentSelectedTable.discount.value}%`
                        : `${currentSelectedTable.discount.value} ${currency}`}
                      ):
                    </span>
                    <div className="flex items-center gap-2">
                      <span>
                        − {tableTotal.discountAmount.toFixed(2)} {currency}
                      </span>
                      <button
                        onClick={handleRemoveDiscount}
                        className="text-red-400 hover:text-red-300 text-xs underline"
                      >
                        Убрать
                      </button>
                    </div>
                  </div>
                )}
                <div className="flex justify-between text-2xl font-bold pt-2">
                  <span>Итого:</span>
                  <span>
                    {tableTotal.total.toFixed(2)} {currency}
                  </span>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row justify-end gap-3 mt-6">
                {currentSelectedTable.orderItems.length === 0 && (
                  <button
                    onClick={() => handleDeleteEmptyTable(currentSelectedTable.id)}
                    className="bg-red-900/50 hover:bg-red-800/60 text-red-200 font-semibold py-2.5 px-4 rounded-xl"
                  >
                    Удалить пустой стол
                  </button>
                )}
                <button
                  onClick={() => setDiscountModalOpen(true)}
                  className="bg-yellow-600 hover:bg-yellow-700 text-white font-bold py-2.5 px-5 rounded-xl"
                >
                  Скидка
                </button>
                <button
                  onClick={() => setCompleteOrderModalOpen(true)}
                  disabled={currentSelectedTable.orderItems.length === 0}
                  className="bg-green-600 hover:bg-green-700 disabled:bg-gray-600 disabled:cursor-not-allowed text-white font-bold py-2.5 px-6 rounded-xl flex items-center justify-center"
                >
                  <CheckIcon className="w-5 h-5 mr-2" />
                  Завершить заказ
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div>
            <div className="flex justify-between items-center mb-6 gap-2">
              <h2 className="text-2xl sm:text-3xl font-bold">Активные столы</h2>
              <button
                onClick={() => setAddTableModalOpen(true)}
                className="flex items-center bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-4 rounded-xl"
              >
                <PlusIcon className="w-5 h-5 mr-1.5" />
                Добавить стол
              </button>
            </div>
            {tables.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {tables.map((table) => (
                  <div
                    key={table.id}
                    onClick={() => setSelectedTable(table)}
                    className="bg-gray-800 p-5 rounded-2xl cursor-pointer hover:bg-gray-750 border border-gray-700 hover:border-blue-500 transition-all active:scale-[0.99]"
                  >
                    <div className="flex justify-between items-start mb-2">
                      <h3 className="text-xl font-bold">{table.name}</h3>
                      <span className="text-xs bg-gray-700 text-gray-300 px-2 py-0.5 rounded-full">
                        {table.orderItems.reduce((s, i) => s + i.quantity, 0)} поз.
                      </span>
                    </div>
                    <p className="text-lg font-semibold text-blue-300">
                      {calculateTotal(table.orderItems, table.discount).total.toFixed(2)}{' '}
                      {currency}
                    </p>
                    <p className="text-xs text-gray-500 mt-2">
                      Открыт: {new Date(table.createdAt).toLocaleTimeString()}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-16">
                <p className="text-gray-400 text-lg">Нет активных столов.</p>
                <p className="text-gray-500 text-sm mt-1">
                  Нажмите «Добавить стол», чтобы начать обслуживание.
                </p>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );

  // --- Manager App View (Mobile Bottom Bar + Tablet/Desktop Sidebar) ---
  const renderManagerApp = () => (
    <div className="min-h-screen flex flex-col md:flex-row bg-gray-900 text-gray-200 pb-20 md:pb-0">
      <aside className="hidden md:flex md:w-64 bg-gray-900 border-r border-gray-800 p-4 flex-col">
        <div className="mb-6">
          <p className="text-xs text-purple-400 font-semibold uppercase tracking-wider">
            {venueInfo.name}
          </p>
          <h1 className="text-2xl font-bold text-white mt-1">Менеджер</h1>
          <p className="text-xs text-gray-400">
            {shiftActive
              ? `Смена: ${shiftDuration} · ${currentShiftRevenue.toFixed(0)} ${currency}`
              : 'Смена неактивна (режим отчётов)'}
          </p>
        </div>
        <nav className="flex flex-col space-y-1.5">
          <button
            onClick={() => setView('waiters')}
            className={`flex items-center p-3 rounded-xl transition-colors ${
              view === 'waiters' ? 'bg-purple-600 text-white' : 'hover:bg-gray-800'
            }`}
          >
            <UserGroupIcon className="h-5 w-5" />
            <span className="ml-3">Официанты</span>
          </button>
          <button
            onClick={() => setView('menu')}
            className={`flex items-center p-3 rounded-xl transition-colors ${
              view === 'menu' ? 'bg-purple-600 text-white' : 'hover:bg-gray-800'
            }`}
          >
            <MenuIcon className="h-5 w-5" />
            <span className="ml-3">Меню</span>
          </button>
          <button
            onClick={() => setView('history')}
            className={`flex items-center p-3 rounded-xl transition-colors ${
              view === 'history' ? 'bg-purple-600 text-white' : 'hover:bg-gray-800'
            }`}
          >
            <HistoryIcon className="h-5 w-5" />
            <span className="ml-3">Заказы смены</span>
          </button>
          <button
            onClick={() => setView('shift_history')}
            className={`flex items-center p-3 rounded-xl transition-colors ${
              view === 'shift_history' ? 'bg-purple-600 text-white' : 'hover:bg-gray-800'
            }`}
          >
            <ClipboardListIcon className="h-5 w-5" />
            <span className="ml-3">История смен</span>
          </button>
        </nav>
        <div className="mt-auto space-y-2">
          <button
            onClick={handleSwitchUser}
            className="w-full bg-gray-700 hover:bg-gray-600 text-white font-semibold py-2.5 px-4 rounded-xl"
          >
            {shiftActive ? 'Сменить пользователя' : 'Назад на главную'}
          </button>
          {shiftActive ? (
            <button
              onClick={() => setEndShiftKeyModalOpen(true)}
              className="w-full bg-red-600 hover:bg-red-700 text-white font-semibold py-2.5 px-4 rounded-xl"
            >
              Завершить смену
            </button>
          ) : (
            <button
              onClick={() => setStartShiftModalOpen(true)}
              className="w-full bg-green-600 hover:bg-green-700 text-white font-semibold py-2.5 px-4 rounded-xl"
            >
              Начать смену
            </button>
          )}
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="md:hidden sticky top-0 z-20 bg-gray-800/95 backdrop-blur border-b border-gray-700 px-4 py-3 flex items-center justify-between">
        <div>
          <p className="text-xs text-purple-400 font-semibold">{venueInfo.name}</p>
          <p className="font-bold text-white text-sm">
            {shiftActive
              ? `Выручка: ${currentShiftRevenue.toFixed(0)} ${currency} · ${shiftDuration}`
              : 'Смена закрыта · Отчёты и меню'}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleSwitchUser}
            className="text-xs bg-gray-700 px-2.5 py-1.5 rounded-lg"
          >
            Выход
          </button>
          {shiftActive ? (
            <button
              onClick={() => setEndShiftKeyModalOpen(true)}
              className="text-xs bg-red-600 px-2.5 py-1.5 rounded-lg font-semibold"
            >
              Закрыть
            </button>
          ) : (
            <button
              onClick={() => setStartShiftModalOpen(true)}
              className="text-xs bg-green-600 px-2.5 py-1.5 rounded-lg font-semibold"
            >
              Начать
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 p-4 sm:p-6 overflow-y-auto">
        {view === 'waiters' ? (
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold mb-6">
              Активные официанты (за смену)
            </h2>
            {activeWaiters.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {activeWaiters.map((name) => (
                  <div
                    key={name}
                    className="bg-gray-800 p-5 rounded-2xl border border-gray-700"
                  >
                    <h3 className="text-xl font-bold text-purple-400">{name}</h3>
                    <p className="text-gray-300 mt-2">
                      Завершено заказов:{' '}
                      <span className="text-2xl font-bold text-white">
                        {waiterStats[name] || 0}
                      </span>
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-16">
                <p className="text-gray-400 text-lg">Нет активных официантов в этой смене.</p>
              </div>
            )}
          </div>
        ) : view === 'menu' ? (
          <div>
            <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
              <h2 className="text-2xl sm:text-3xl font-bold">Управление меню</h2>
              <button
                onClick={() => setAddMenuModal({ type: 'category' })}
                className="flex items-center bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-4 rounded-xl"
              >
                <PlusIcon className="w-5 h-5 mr-1.5" />
                Добавить категорию
              </button>
            </div>
            <div className="space-y-4">
              {menu.map((category) => (
                <div
                  key={category.id}
                  className="bg-gray-800 border border-gray-700 p-4 rounded-2xl"
                >
                  <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
                    <h3 className="text-xl font-semibold">{category.name}</h3>
                    <div className="flex items-center space-x-3">
                      {category.subcategories.length === 0 && (
                        <button
                          onClick={() =>
                            setAddMenuModal({ type: 'product', parentId: category.id })
                          }
                          className="text-blue-400 hover:text-blue-300 text-sm"
                        >
                          + Продукт
                        </button>
                      )}
                      {category.products.length === 0 && (
                        <button
                          onClick={() =>
                            setAddMenuModal({ type: 'subcategory', parentId: category.id })
                          }
                          className="text-blue-400 hover:text-blue-300 text-sm"
                        >
                          + Подкатегория
                        </button>
                      )}
                      <button
                        onClick={() =>
                          setDeleteConfirmation({
                            type: 'category',
                            id: category.id,
                            name: category.name,
                          })
                        }
                        className="text-red-500 hover:text-red-400"
                      >
                        <TrashIcon className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                  {category.products.length > 0 && category.subcategories.length === 0 && (
                    <div className="space-y-1.5 pl-3 mb-2">
                      {category.products.map((prod) => (
                        <div
                          key={prod.id}
                          className="flex justify-between items-center text-gray-300 py-1"
                        >
                          <span>{prod.name}</span>
                          <div className="flex items-center">
                            <span>
                              {prod.price} {currency}
                            </span>
                            <button
                              onClick={() =>
                                setDeleteConfirmation({
                                  type: 'product',
                                  id: prod.id,
                                  name: prod.name,
                                })
                              }
                              className="text-red-500 hover:text-red-400 ml-3"
                            >
                              <TrashIcon className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {category.subcategories.length > 0 && (
                    <div className="space-y-3 pt-2 pl-4 border-l-2 border-gray-700">
                      {category.subcategories.map((sub) => (
                        <div key={sub.id}>
                          <div className="flex justify-between items-center mb-2">
                            <h4 className="text-lg font-medium text-gray-300">{sub.name}</h4>
                            <div className="flex items-center space-x-2">
                              <button
                                onClick={() =>
                                  setAddMenuModal({ type: 'product', parentId: sub.id })
                                }
                                className="text-blue-400 hover:text-blue-300 text-sm"
                              >
                                + Продукт
                              </button>
                              <button
                                onClick={() =>
                                  setDeleteConfirmation({
                                    type: 'subcategory',
                                    id: sub.id,
                                    name: sub.name,
                                  })
                                }
                                className="text-red-500 hover:text-red-400"
                              >
                                <TrashIcon className="w-5 h-5" />
                              </button>
                            </div>
                          </div>
                          <div className="space-y-1.5 pl-3">
                            {sub.products.map((prod) => (
                              <div
                                key={prod.id}
                                className="flex justify-between items-center text-gray-300 py-1"
                              >
                                <span>{prod.name}</span>
                                <div className="flex items-center">
                                  <span>
                                    {prod.price} {currency}
                                  </span>
                                  <button
                                    onClick={() =>
                                      setDeleteConfirmation({
                                        type: 'product',
                                        id: prod.id,
                                        name: prod.name,
                                      })
                                    }
                                    className="text-red-500 hover:text-red-400 ml-3"
                                  >
                                    <TrashIcon className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : view === 'shift_history' ? (
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold mb-6">История смен</h2>
            <div className="space-y-4">
              {shiftHistory.length > 0 ? (
                shiftHistory.map((shift) => (
                  <div
                    key={shift.id}
                    className="bg-gray-800 border border-gray-700 rounded-2xl"
                  >
                    <div className="w-full flex justify-between items-center p-4 text-left">
                      <div>
                        <p className="font-bold text-base sm:text-lg">
                          Смена от {new Date(shift.startTime).toLocaleString()}
                        </p>
                        <p className="text-sm text-gray-400">
                          Длительность: {shift.duration} · Выручка:{' '}
                          {shift.totalRevenue.toFixed(2)} {currency}
                        </p>
                      </div>
                      <div className="flex items-center space-x-3">
                        <button
                          onClick={() =>
                            setDeleteConfirmation({
                              type: 'shift',
                              id: shift.id,
                              name: `смену от ${new Date(shift.startTime).toLocaleString()}`,
                            })
                          }
                          className="text-red-500 hover:text-red-400"
                        >
                          <TrashIcon className="w-5 h-5" />
                        </button>
                        <button
                          onClick={() =>
                            setExpandedShiftId(
                              expandedShiftId === shift.id ? null : shift.id
                            )
                          }
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            className={`h-6 w-6 transition-transform ${
                              expandedShiftId === shift.id ? 'rotate-180' : ''
                            }`}
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M19 9l-7 7-7-7"
                            />
                          </svg>
                        </button>
                      </div>
                    </div>
                    {expandedShiftId === shift.id && (
                      <div className="p-4 border-t border-gray-700 space-y-3">
                        {/* Shift summary strip */}
                        <div className="grid grid-cols-3 gap-2 bg-gray-900/60 rounded-xl p-3 text-center text-xs sm:text-sm">
                          <div>
                            <p className="text-gray-400">Заказов</p>
                            <p className="font-bold text-white">{shift.orders.length}</p>
                          </div>
                          <div>
                            <p className="text-gray-400">Наличные</p>
                            <p className="font-bold text-green-400">
                              {shift.orders
                                .filter((o) => o.paymentMethod !== 'card')
                                .reduce((s, o) => s + o.total, 0)
                                .toFixed(2)}{' '}
                              {currency}
                            </p>
                          </div>
                          <div>
                            <p className="text-gray-400">Карта</p>
                            <p className="font-bold text-blue-400">
                              {shift.orders
                                .filter((o) => o.paymentMethod === 'card')
                                .reduce((s, o) => s + o.total, 0)
                                .toFixed(2)}{' '}
                              {currency}
                            </p>
                          </div>
                        </div>

                        <h4 className="font-semibold text-sm text-gray-300">
                          Заказы за смену (нажмите для полного состава):
                        </h4>
                        {shift.orders.length > 0 ? (
                          <div className="space-y-2">
                            {shift.orders.map((order) => {
                              const isOrderOpen = expandedShiftOrderId === order.id;
                              return (
                                <div
                                  key={order.id}
                                  className="bg-gray-700/80 border border-gray-600/60 rounded-xl overflow-hidden"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedShiftOrderId(isOrderOpen ? null : order.id)
                                    }
                                    className="w-full p-3 flex justify-between items-center text-left hover:bg-gray-700 transition-colors"
                                  >
                                    <div>
                                      <p className="font-bold text-white">
                                        {order.tableName} ({order.waiterName})
                                      </p>
                                      <p className="text-xs text-gray-300">
                                        {new Date(order.completedAt).toLocaleTimeString()} ·{' '}
                                        {order.paymentMethod === 'card' ? 'Карта' : 'Наличные'} ·{' '}
                                        {order.orderItems.reduce((s, i) => s + i.quantity, 0)} поз.
                                      </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <p className="font-bold text-white">
                                        {order.total.toFixed(2)} {currency}
                                      </p>
                                      <svg
                                        xmlns="http://www.w3.org/2000/svg"
                                        className={`h-4 w-4 text-gray-300 transition-transform ${
                                          isOrderOpen ? 'rotate-180' : ''
                                        }`}
                                        fill="none"
                                        viewBox="0 0 24 24"
                                        stroke="currentColor"
                                      >
                                        <path
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                          strokeWidth={2}
                                          d="M19 9l-7 7-7-7"
                                        />
                                      </svg>
                                    </div>
                                  </button>
                                  {isOrderOpen && (
                                    <div className="px-3 pb-3 pt-2 border-t border-gray-600/70 bg-gray-800/70 text-sm">
                                      <div className="space-y-1 mb-2">
                                        {order.orderItems.map((item) => (
                                          <div
                                            key={item.product.id}
                                            className="flex justify-between text-gray-200"
                                          >
                                            <span>
                                              {item.product.name} × {item.quantity}{' '}
                                              <span className="text-xs text-gray-400">
                                                ({item.product.price} {currency})
                                              </span>
                                            </span>
                                            <span className="font-medium">
                                              {item.product.price * item.quantity} {currency}
                                            </span>
                                          </div>
                                        ))}
                                      </div>
                                      <div className="border-t border-gray-700 pt-2 space-y-0.5 text-xs sm:text-sm">
                                        <div className="flex justify-between text-gray-400">
                                          <span>Подытог:</span>
                                          <span>
                                            {order.subtotal} {currency}
                                          </span>
                                        </div>
                                        {order.discount && (
                                          <div className="flex justify-between text-yellow-400">
                                            <span>
                                              Скидка (
                                              {order.discount.type === 'percentage'
                                                ? `${order.discount.value}%`
                                                : `${order.discount.value} ${currency}`}
                                              ):
                                            </span>
                                            <span>
                                              − {order.discountAmount.toFixed(2)} {currency}
                                            </span>
                                          </div>
                                        )}
                                        <div className="flex justify-between font-bold text-white pt-1">
                                          <span>Итого:</span>
                                          <span>
                                            {order.total.toFixed(2)} {currency}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="text-gray-400">Заказов за эту смену не было.</p>
                        )}
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <div className="text-center py-16">
                  <p className="text-gray-400 text-lg">История смен пуста.</p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold mb-6">Заказы (текущая смена)</h2>
            <div className="space-y-4">
              {orderHistory.length > 0 ? (
                orderHistory.map((order) => (
                  <div
                    key={order.id}
                    className="bg-gray-800 border border-gray-700 rounded-2xl"
                  >
                    <button
                      onClick={() =>
                        setExpandedOrderId(expandedOrderId === order.id ? null : order.id)
                      }
                      className="w-full flex justify-between items-center p-4 text-left"
                    >
                      <div>
                        <p className="font-bold text-base sm:text-lg">
                          {order.tableName} ({order.waiterName})
                        </p>
                        <p className="text-xs text-gray-400">
                          {new Date(order.completedAt).toLocaleString()} ·{' '}
                          {order.paymentMethod === 'card' ? 'Карта' : 'Наличные'}
                        </p>
                      </div>
                      <div className="flex items-center">
                        <span className="text-lg sm:text-xl font-bold mr-3">
                          {order.total.toFixed(2)} {currency}
                        </span>
                      </div>
                    </button>
                    {expandedOrderId === order.id && (
                      <div className="p-4 border-t border-gray-700">
                        <div className="space-y-1 mb-3">
                          {order.orderItems.map((item) => (
                            <div
                              key={item.product.id}
                              className="flex justify-between text-gray-300 text-sm"
                            >
                              <span>
                                {item.product.name} ({item.quantity} шт.)
                              </span>
                              <span>
                                {item.product.price * item.quantity} {currency}
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="border-t border-gray-600 pt-2 text-sm">
                          <div className="flex justify-between">
                            <span>Подытог:</span>
                            <span>
                              {order.subtotal} {currency}
                            </span>
                          </div>
                          {order.discount && (
                            <div className="flex justify-between text-yellow-400">
                              <span>Скидка:</span>
                              <span>
                                − {order.discountAmount.toFixed(2)} {currency}
                              </span>
                            </div>
                          )}
                          <div className="flex justify-between font-bold mt-1 text-base">
                            <span>Итого:</span>
                            <span>
                              {order.total.toFixed(2)} {currency}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <div className="text-center py-16">
                  <p className="text-gray-400 text-lg">История заказов за эту смену пуста.</p>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-gray-800 border-t border-gray-700 grid grid-cols-4 text-xs">
        <button
          onClick={() => setView('waiters')}
          className={`flex flex-col items-center py-2.5 ${
            view === 'waiters' ? 'text-purple-400' : 'text-gray-400'
          }`}
        >
          <UserGroupIcon className="w-5 h-5 mb-0.5" />
          Официанты
        </button>
        <button
          onClick={() => setView('menu')}
          className={`flex flex-col items-center py-2.5 ${
            view === 'menu' ? 'text-purple-400' : 'text-gray-400'
          }`}
        >
          <MenuIcon className="w-5 h-5 mb-0.5" />
          Меню
        </button>
        <button
          onClick={() => setView('history')}
          className={`flex flex-col items-center py-2.5 ${
            view === 'history' ? 'text-purple-400' : 'text-gray-400'
          }`}
        >
          <HistoryIcon className="w-5 h-5 mb-0.5" />
          Заказы
        </button>
        <button
          onClick={() => setView('shift_history')}
          className={`flex flex-col items-center py-2.5 ${
            view === 'shift_history' ? 'text-purple-400' : 'text-gray-400'
          }`}
        >
          <ClipboardListIcon className="w-5 h-5 mb-0.5" />
          Смены
        </button>
      </nav>
    </div>
  );

  // --- Pre-Shift / Role Selection ---
  let roleSelectionContent;
  switch (preShiftView) {
    case 'waiter_login':
      roleSelectionContent = (
        <div className="w-full max-w-md p-4">
          <h1 className="text-3xl font-bold text-white mb-4 text-center">Вход для официанта</h1>
          <form
            className="w-full"
            onSubmit={(e) => {
              e.preventDefault();
              const name = (
                e.currentTarget.elements.namedItem('waiterName') as HTMLInputElement
              ).value;
              handleWaiterLogin(name);
            }}
          >
            <input
              type="text"
              name="waiterName"
              placeholder="Например, 'Алексей'"
              className="w-full bg-gray-700 border border-gray-600 rounded-xl p-3 text-white mb-4 text-lg"
              required
              autoFocus
            />
            <button
              type="submit"
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-xl text-lg"
            >
              Войти
            </button>
          </form>
          <button
            onClick={() => setPreShiftView('role_selection')}
            className="mt-6 text-gray-400 hover:text-white w-full text-center"
          >
            Назад к выбору роли
          </button>
        </div>
      );
      break;
    case 'manager_login':
      roleSelectionContent = (
        <div className="w-full max-w-md p-4">
          <h1 className="text-3xl font-bold text-white mb-4 text-center">Вход для менеджера</h1>
          <form
            className="w-full"
            onSubmit={(e) => {
              e.preventDefault();
              const key = (
                e.currentTarget.elements.namedItem('managerKey') as HTMLInputElement
              ).value;
              handleManagerLogin(key);
            }}
          >
            <p className="text-gray-400 mb-4 text-center">Введите ключ доступа заведения.</p>
            <input
              type="password"
              name="managerKey"
              placeholder="Ключ доступа"
              className="w-full bg-gray-700 border border-gray-600 rounded-xl p-3 text-white mb-2 text-lg"
              required
              autoFocus
            />
            {managerKeyError && (
              <p className="text-red-500 text-sm mb-4">{managerKeyError}</p>
            )}
            <button
              type="submit"
              className="w-full bg-purple-600 hover:bg-purple-700 text-white font-bold py-3 px-4 rounded-xl mt-2 text-lg"
            >
              Войти
            </button>
          </form>
          <button
            onClick={() => setPreShiftView('role_selection')}
            className="mt-6 text-gray-400 hover:text-white w-full text-center"
          >
            Назад к выбору роли
          </button>
        </div>
      );
      break;
    default:
      roleSelectionContent = (
        <div className="text-center p-4">
          <img src={logo} alt="Логотип" className="w-20 h-20 mb-4 mx-auto rounded-xl" />
          <p className="text-sm font-semibold text-blue-400 uppercase tracking-wider mb-1">
            {venueInfo.name}
          </p>
          <h1 className="text-3xl sm:text-5xl font-bold text-white mb-3">Выберите роль</h1>
          <p className="text-lg text-gray-400 mb-8">Кто вы?</p>
          <div className="flex flex-col sm:flex-row justify-center gap-4">
            <button
              onClick={() => setPreShiftView('waiter_login')}
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-3.5 px-8 rounded-xl text-lg"
            >
              Официант
            </button>
            <button
              onClick={() => setPreShiftView('manager_login')}
              className="bg-purple-600 hover:bg-purple-700 text-white font-bold py-3.5 px-8 rounded-xl text-lg"
            >
              Менеджер
            </button>
          </div>
        </div>
      );
  }

  return (
    <>
      {!shiftActive && currentUserRole !== 'manager' ? (
        <div className="min-h-screen flex flex-col justify-center items-center bg-gray-900 p-4 text-center">
          <p className="text-sm font-semibold text-blue-400 uppercase tracking-wider mb-2">
            {venueInfo.name}
          </p>
          <HistoryIcon className="w-16 h-16 text-gray-500 mb-4" />
          <h1 className="text-3xl sm:text-5xl font-bold text-white mb-3">Смена неактивна</h1>
          <p className="text-base sm:text-xl text-gray-400 mb-8">
            Нажмите, чтобы начать новый рабочий день, или войдите как менеджер для просмотра отчётов.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 w-full max-w-md justify-center">
            <button
              onClick={() => setStartShiftModalOpen(true)}
              className="bg-green-600 hover:bg-green-700 text-white font-bold py-4 px-8 rounded-xl text-lg sm:text-xl"
            >
              Начать смену
            </button>
            <button
              onClick={() => {
                setManagerKeyError(null);
                setPreShiftManagerModalOpen(true);
              }}
              className="bg-purple-600 hover:bg-purple-700 text-white font-bold py-4 px-6 rounded-xl text-lg"
            >
              Менеджер (отчёты)
            </button>
          </div>
          <button
            onClick={() => selectVenue(null)}
            className="mt-8 text-sm text-gray-400 hover:text-white"
          >
            ← Сменить заведение
          </button>
        </div>
      ) : currentUserRole ? (
        currentUserRole === 'waiter' ? renderWaiterApp() : renderManagerApp()
      ) : (
        <div className="min-h-screen flex flex-col items-center bg-gray-900">
          <header className="w-full p-4 bg-gray-800 shadow-lg flex flex-wrap justify-between items-center gap-3 sticky top-0 z-10">
            <div className="text-left">
              <h2 className="text-lg font-bold text-green-400">
                {venueInfo.name} · Смена активна
              </h2>
              <button
                onClick={() => selectVenue(null)}
                className="text-xs text-gray-400 hover:text-white"
              >
                Сменить заведение
              </button>
            </div>
            <div className="text-2xl sm:text-3xl font-mono bg-gray-900 text-white px-3 py-1.5 rounded-lg">
              {shiftDuration}
            </div>
            <button
              onClick={() => setEndShiftKeyModalOpen(true)}
              className="bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-4 rounded-xl text-sm"
            >
              Завершить смену
            </button>
          </header>
          <main className="flex-grow flex items-center justify-center w-full">
            {roleSelectionContent}
          </main>
        </div>
      )}

      {/* --- Modals --- */}
      <Modal
        title="Начать новую смену?"
        isOpen={startShiftModalOpen}
        onClose={() => setStartShiftModalOpen(false)}
      >
        <p className="mb-6">Вся статистика текущей смены и активные столы будут сброшены.</p>
        <div className="flex justify-end space-x-3">
          <button
            onClick={() => setStartShiftModalOpen(false)}
            className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded-lg"
          >
            Отмена
          </button>
          <button
            onClick={handleConfirmStartShift}
            className="bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded-lg"
          >
            Начать смену
          </button>
        </div>
      </Modal>

      <Modal
        title="Завершение смены"
        isOpen={endShiftKeyModalOpen}
        onClose={() => {
          setEndShiftKeyModalOpen(false);
          setManagerKeyError(null);
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const key = (
              e.currentTarget.elements.namedItem('managerKey') as HTMLInputElement
            ).value;
            handleConfirmEndShift(key);
          }}
        >
          <p className="text-gray-300 mb-4">Для завершения смены введите ключ менеджера.</p>
          <input
            type="password"
            name="managerKey"
            placeholder="Ключ доступа"
            className="w-full bg-gray-700 border border-gray-600 rounded-lg p-3 text-white mb-2 text-lg"
            required
            autoFocus
          />
          {managerKeyError && <p className="text-red-500 text-sm mb-4">{managerKeyError}</p>}
          <div className="flex justify-end space-x-3 mt-4">
            <button
              type="button"
              onClick={() => {
                setEndShiftKeyModalOpen(false);
                setManagerKeyError(null);
              }}
              className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded-lg"
            >
              Отмена
            </button>
            <button
              type="submit"
              className="bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-4 rounded-lg"
            >
              Завершить
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        title="Добавить новый стол"
        isOpen={addTableModalOpen}
        onClose={() => setAddTableModalOpen(false)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const name = (
              e.currentTarget.elements.namedItem('tableName') as HTMLInputElement
            ).value;
            if (name) handleAddTable(name);
          }}
        >
          <input
            type="text"
            name="tableName"
            placeholder="Название стола, например, 'Стол 5'"
            className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2.5 text-white mb-4"
            required
            autoFocus
          />
          <button
            type="submit"
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-4 rounded-lg"
          >
            Добавить
          </button>
        </form>
      </Modal>

      <Modal
        title="Вход менеджера (отчёты и меню)"
        isOpen={preShiftManagerModalOpen}
        onClose={() => {
          setPreShiftManagerModalOpen(false);
          setManagerKeyError(null);
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const key = (
              e.currentTarget.elements.namedItem('preShiftManagerKey') as HTMLInputElement
            ).value;
            handleManagerLogin(key);
          }}
        >
          <p className="text-gray-300 text-sm mb-4">
            Вы сможете посмотреть историю прошлых смен и отредактировать меню без открытия новой смены.
          </p>
          <input
            type="password"
            name="preShiftManagerKey"
            placeholder="Ключ доступа менеджера"
            className="w-full bg-gray-700 border border-gray-600 rounded-lg p-3 text-white mb-2 text-lg"
            required
            autoFocus
          />
          {managerKeyError && <p className="text-red-500 text-sm mb-4">{managerKeyError}</p>}
          <button
            type="submit"
            className="w-full bg-purple-600 hover:bg-purple-700 text-white font-bold py-3 rounded-lg mt-2"
          >
            Войти в панель менеджера
          </button>
        </form>
      </Modal>

      <MenuPickerModal
        isOpen={addItemModalOpen}
        onClose={() => setAddItemModalOpen(false)}
        menu={menu}
        currency={currency}
        orderItems={currentSelectedTable?.orderItems || []}
        onAddProduct={handleAddItemToOrder}
        onRemoveProduct={handleRemoveItemFromOrder}
      />

      <Modal
        title="Применить скидку"
        isOpen={discountModalOpen}
        onClose={() => {
          setDiscountModalOpen(false);
          setDiscountError(null);
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const type = (
              e.currentTarget.elements.namedItem('discountType') as HTMLSelectElement
            ).value as DiscountType;
            const value = parseFloat(
              (e.currentTarget.elements.namedItem('discountValue') as HTMLInputElement).value
            );
            if (!isNaN(value) && value > 0) handleApplyDiscount(type, value);
          }}
        >
          <select
            name="discountType"
            className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2.5 text-white mb-4"
          >
            <option value="percentage">Процент (%)</option>
            <option value="fixed">Фиксированная ({currency})</option>
          </select>
          <input
            type="number"
            name="discountValue"
            placeholder="Значение скидки"
            min="0"
            step="any"
            className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2.5 text-white mb-4"
            required
            autoFocus
          />
          {discountError && <p className="text-red-500 text-sm mb-4">{discountError}</p>}
          <button
            type="submit"
            className="w-full bg-yellow-600 hover:bg-yellow-700 text-white font-bold py-2.5 px-4 rounded-lg"
          >
            Применить
          </button>
        </form>
      </Modal>

      <Modal
        title="Закрытие заказа"
        isOpen={completeOrderModalOpen}
        onClose={() => setCompleteOrderModalOpen(false)}
      >
        <p className="mb-4">
          Завершить заказ для стола «{currentSelectedTable?.name}» на сумму{' '}
          <strong>
            {tableTotal.total.toFixed(2)} {currency}
          </strong>
          ?
        </p>
        <div className="mb-6">
          <p className="text-xs text-gray-400 mb-2">Способ оплаты</p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPaymentMethod('cash')}
              className={`py-2.5 rounded-xl font-semibold border ${
                paymentMethod === 'cash'
                  ? 'bg-green-600/20 border-green-500 text-green-300'
                  : 'bg-gray-700 border-gray-600 text-gray-300'
              }`}
            >
              Наличные
            </button>
            <button
              type="button"
              onClick={() => setPaymentMethod('card')}
              className={`py-2.5 rounded-xl font-semibold border ${
                paymentMethod === 'card'
                  ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                  : 'bg-gray-700 border-gray-600 text-gray-300'
              }`}
            >
              Карта
            </button>
          </div>
        </div>
        <div className="flex justify-end space-x-3">
          <button
            onClick={() => setCompleteOrderModalOpen(false)}
            className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded-lg"
          >
            Отмена
          </button>
          <button
            onClick={handleCompleteOrder}
            className="bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded-lg"
          >
            Подтвердить
          </button>
        </div>
      </Modal>

      <Modal
        title={
          addMenuModal?.type === 'category'
            ? 'Новая категория'
            : addMenuModal?.type === 'subcategory'
            ? 'Новая подкатегория'
            : 'Новый продукт'
        }
        isOpen={!!addMenuModal}
        onClose={() => setAddMenuModal(null)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const name = (
              e.currentTarget.elements.namedItem('itemName') as HTMLInputElement
            ).value;
            const priceEl = e.currentTarget.elements.namedItem(
              'itemPrice'
            ) as HTMLInputElement;
            const price = priceEl ? parseFloat(priceEl.value) : undefined;
            if (name) handleAddMenuItem(name, price);
          }}
        >
          <input
            type="text"
            name="itemName"
            placeholder="Название"
            className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2.5 text-white mb-4"
            required
            autoFocus
          />
          {addMenuModal?.type === 'product' && (
            <input
              type="number"
              name="itemPrice"
              placeholder={`Цена (${currency})`}
              min="0"
              step="any"
              className="w-full bg-gray-700 border border-gray-600 rounded-lg p-2.5 text-white mb-4"
              required
            />
          )}
          <button
            type="submit"
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-4 rounded-lg"
          >
            Добавить
          </button>
        </form>
      </Modal>

      <Modal
        title="Подтвердите удаление"
        isOpen={!!deleteConfirmation}
        onClose={() => setDeleteConfirmation(null)}
      >
        <p className="mb-6">
          Вы уверены, что хотите удалить «{deleteConfirmation?.name}»? Это действие необратимо.
        </p>
        <div className="flex justify-end space-x-3">
          <button
            onClick={() => setDeleteConfirmation(null)}
            className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded-lg"
          >
            Отмена
          </button>
          <button
            onClick={handleConfirmDelete}
            className="bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-4 rounded-lg"
          >
            Удалить
          </button>
        </div>
      </Modal>
    </>
  );
}
