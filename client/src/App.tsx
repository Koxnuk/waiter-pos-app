import React, { useState, useMemo, useEffect } from 'react';
import io from 'socket.io-client';
import type { Table, OrderItem, Discount, DiscountType, Category, Product, Role, CompletedOrder, ShiftHistoryEntry } from './types';
import { MenuIcon, TableIcon, PlusIcon, BackIcon, CheckIcon, HistoryIcon, UserGroupIcon, TrashIcon, ClipboardListIcon } from './components/icons';
import Modal from './components/Modal';
import logo from './assets/logo.png';

// Подключаемся к WebSocket серверу
const socket = io();

// --- Вспомогательные функции ---
const calculateTotal = (orderItems: OrderItem[], discount: Discount | null) => {
    const subtotal = orderItems.reduce((acc, item) => acc + item.product.price * item.quantity, 0);
    if (!discount) return { subtotal, total: subtotal, discountAmount: 0 };
    
    let discountAmount = 0;
    if (discount.type === 'percentage') {
        discountAmount = (subtotal * discount.value) / 100;
    } else {
        discountAmount = discount.value;
    }
    const total = Math.max(0, subtotal - discountAmount);
    return { subtotal, total, discountAmount };
};


export default function App() {
  // --- Управление состоянием ---
  const [shiftActive, setShiftActive] = useState<boolean>(false);
  const [shiftStartTime, setShiftStartTime] = useState<number | null>(null);
  const [shiftDuration, setShiftDuration] = useState<string>('00:00:00');
  const [shiftHistory, setShiftHistory] = useState<ShiftHistoryEntry[]>([]);
  
  const [currentUserRole, setCurrentUserRole] = useState<Role | null>(null);
  const [managerToken, setManagerToken] = useState<string | null>(null);
  const [currentWaiterName, setCurrentWaiterName] = useState<string | null>(null);
  const [activeWaiters, setActiveWaiters] = useState<string[]>([]);
  
  const [preShiftView, setPreShiftView] = useState<'role_selection' | 'waiter_login' | 'manager_login'>('role_selection');
  const [view, setView] = useState<'tables' | 'menu' | 'history' | 'waiters' | 'shift_history'>('tables');
  
  const [tables, setTables] = useState<Table[]>([]);
  const [menu, setMenu] = useState<Category[]>([]);
  const [orderHistory, setOrderHistory] = useState<CompletedOrder[]>([]);
  const [selectedTable, setSelectedTable] = useState<Table | null>(null);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [expandedShiftId, setExpandedShiftId] = useState<string | null>(null);

  // Состояния модальных окон
  const [startShiftModalOpen, setStartShiftModalOpen] = useState(false);
  const [endShiftKeyModalOpen, setEndShiftKeyModalOpen] = useState(false);
  const [addTableModalOpen, setAddTableModalOpen] = useState(false);
  const [addItemModalOpen, setAddItemModalOpen] = useState(false);
  const [discountModalOpen, setDiscountModalOpen] = useState(false);
  const [completeOrderModalOpen, setCompleteOrderModalOpen] = useState(false);
  const [addMenuModal, setAddMenuModal] = useState<{type: 'category' | 'subcategory' | 'product', parentId?: string} | null>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState<{ type: string, id: string, name: string } | null>(null);
  const [managerKeyError, setManagerKeyError] = useState<string | null>(null);
  const [discountError, setDiscountError] = useState<string | null>(null); // <-- НОВОЕ СОСТОЯНИЕ

  // --- Эффекты ---
  useEffect(() => {
    // Получаем начальное состояние с сервера
    const fetchInitialData = async () => {
      try {
        const res = await fetch('/api/state');
        const data = await res.json();
        setShiftActive(data.shiftActive);
        setShiftStartTime(data.shiftStartTime);
        setTables(data.tables);
        setMenu(data.menu);
        setOrderHistory(data.orderHistory);
        setActiveWaiters(data.activeWaiters);
        setShiftHistory(data.shiftHistory);
      } catch (error) {
        console.error("Не удалось получить начальное состояние:", error);
      }
    };
    
    fetchInitialData();
    
    // Подписываемся на обновления состояния от сервера
    socket.on('state_update', (data) => {
      setShiftActive(data.shiftActive);
      setShiftStartTime(data.shiftStartTime);
      setTables(data.tables);
      setMenu(data.menu);
      setOrderHistory(data.orderHistory);
      setActiveWaiters(data.activeWaiters);
      setShiftHistory(data.shiftHistory);
    });

    // Отписываемся при размонтировании компонента
    return () => {
      socket.off('state_update');
    };
  }, []);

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


  // --- Обработчики событий (теперь асинхронные) ---
  const handleConfirmStartShift = async () => {
    await fetch('/api/shift/start', { method: 'POST' });
    setStartShiftModalOpen(false);
    setCurrentUserRole(null);
    setPreShiftView('role_selection');
  };
  
  const handleConfirmEndShift = async (key: string) => {
    try {
        const res = await fetch('/api/shift/end', {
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
    } catch (error) {
        setManagerKeyError('Ошибка сервера.');
    }
  };
  
  const handleSwitchUser = () => {
    setCurrentUserRole(null);
    setManagerToken(null);
    setCurrentWaiterName(null);
    setPreShiftView('role_selection');
  };
  
  const handleManagerLogin = async (key: string) => {
     try {
        const res = await fetch('/api/auth/manager', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ managerKey: key }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
            setManagerKeyError(null);
            setManagerToken(data.token ?? null);
            setCurrentUserRole('manager');
            setView('waiters');
        } else {
            setManagerKeyError(data.message || 'Неверный ключ.');
        }
    } catch (error) {
        setManagerKeyError('Ошибка подключения.');
    }
  };
  
  const handleWaiterLogin = async (name: string) => {
    const trimmedName = name.trim();
    if (trimmedName) {
      await fetch('/api/waiter/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: trimmedName }),
      });
      setCurrentUserRole('waiter');
      setCurrentWaiterName(trimmedName);
      setView('tables');
    }
  };

  const handleAddTable = async (name: string) => {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    await fetch('/api/tables', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: trimmedName }),
    });
    setAddTableModalOpen(false);
  };

  const handleSelectTable = (table: Table) => setSelectedTable(table);

  const handleUpdateOrder = async (tableId: string, orderItems: OrderItem[]) => {
      await fetch(`/api/tables/${tableId}/order`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderItems }),
      });
  };

  const handleAddItemToOrder = (product: Product) => {
    const currentTable = tables.find(t => t.id === selectedTable?.id);
    if (!currentTable) return;
    const existingItem = currentTable.orderItems.find(item => item.product.id === product.id);
    const updatedOrderItems = existingItem
      ? currentTable.orderItems.map(item =>
          item.product.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        )
      : [...currentTable.orderItems, { product, quantity: 1 }];
    handleUpdateOrder(currentTable.id, updatedOrderItems);
  };
  
  const handleRemoveItemFromOrder = (productId: string) => {
    const currentTable = tables.find(t => t.id === selectedTable?.id);
    if (!currentTable) return;
    const updatedOrderItems = currentTable.orderItems.flatMap(item => {
      if (item.product.id !== productId) return [item];
      return item.quantity > 1 ? [{ ...item, quantity: item.quantity - 1 }] : [];
    });
    handleUpdateOrder(currentTable.id, updatedOrderItems);
  };

  // ИЗМЕНЕННАЯ ФУНКЦИЯ
  const handleApplyDiscount = async (type: DiscountType, value: number) => {
      if (!selectedTable) return;

      // --- ВАЛИДАЦИЯ НА КЛИЕНТЕ ---
      if (type === 'fixed' && value > tableTotal.subtotal) {
          setDiscountError(`Скидка не может быть больше суммы заказа (${tableTotal.subtotal} руб.)`);
          return;
      }
      if (type === 'percentage' && value > 100) {
          setDiscountError('Процентная скидка не может быть больше 100%');
          return;
      }
      // --- КОНЕЦ ВАЛИДАЦИИ ---

      setDiscountError(null); // Очищаем предыдущие ошибки

      try {
          const res = await fetch(`/api/tables/${selectedTable.id}/discount`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ type, value }),
          });

          if (!res.ok) {
              const errorData = await res.json();
              setDiscountError(errorData.message || 'Произошла ошибка на сервере');
          } else {
              setDiscountModalOpen(false); // Закрываем модальное окно только при успехе
          }
      } catch (error) {
          setDiscountError('Ошибка подключения к серверу.');
      }
  };
  
  const handleRemoveDiscount = async () => {
    if (!selectedTable) return;
    await fetch(`/api/tables/${selectedTable.id}/discount`, { method: 'DELETE' });
  }

  const handleCompleteOrder = async () => {
    if (!selectedTable || !currentWaiterName) return;
    await fetch('/api/orders/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tableId: selectedTable.id, waiterName: currentWaiterName }),
    });
    setSelectedTable(null);
    setCompleteOrderModalOpen(false);
  };
  
  const handleAddMenuItem = async (name: string, price?: number) => {
    if (!addMenuModal) return;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (managerToken) {
      headers.Authorization = `Bearer ${managerToken}`;
    }
    await fetch('/api/menu', {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...addMenuModal, name, price }),
    });
    setAddMenuModal(null);
  };

  const handleDeleteItem = (type: string, id: string, name: string) => {
    setDeleteConfirmation({ type, id, name });
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmation) return;
    const { type, id } = deleteConfirmation;
    let url = '';
    if (['category', 'subcategory', 'product'].includes(type)) {
      url = `/api/menu/${type}/${id}`;
    } else if (type === 'shift') {
      url = `/api/shift/${id}`;
    }
    
    if (url) {
        const headers: Record<string, string> = {};
        if (managerToken) {
          headers.Authorization = `Bearer ${managerToken}`;
        }
        await fetch(url, { method: 'DELETE', headers });
    }
    
    setDeleteConfirmation(null);
  };

  // --- Мемоизированные значения ---
  const tableTotal = useMemo(() => {
    const currentTable = tables.find(t => t.id === selectedTable?.id);
    if (!currentTable) return { subtotal: 0, total: 0, discountAmount: 0 };
    return calculateTotal(currentTable.orderItems, currentTable.discount);
  }, [selectedTable, tables]);
  
  const waiterStats = useMemo(() => {
    const stats: { [key: string]: number } = {};
    orderHistory.forEach(order => {
        if (order.waiterName) {
            stats[order.waiterName] = (stats[order.waiterName] || 0) + 1;
        }
    });
    return stats;
  }, [orderHistory]);
  
  const currentSelectedTable = useMemo(() => tables.find(t => t.id === selectedTable?.id), [tables, selectedTable]);

  // --- Рендер-логика ---
  const WaiterApp = () => (
     <div className="min-h-screen flex bg-gray-900 text-gray-200">
        <aside className="w-20 lg:w-64 bg-gray-900 border-r border-gray-800 p-4 flex flex-col">
            <h1 className="text-xl lg:text-3xl font-bold text-white mb-2"><span className="hidden lg:inline">{currentWaiterName}</span></h1>
            <p className="text-sm text-gray-400 mb-6 hidden lg:block">Роль: <span className="font-semibold text-white capitalize">{currentUserRole}</span></p>
            <nav className="flex flex-col space-y-2">
                <button onClick={() => { setView('tables'); setSelectedTable(null); }} className={`flex items-center p-3 rounded-lg transition-colors ${view === 'tables' ? 'bg-blue-600 text-white' : 'hover:bg-gray-800'}`}>
                    <TableIcon className="h-6 w-6" />
                    <span className="ml-4 hidden lg:inline">Столы</span>
                </button>
            </nav>
            <div className="mt-auto space-y-2">
                <button onClick={handleSwitchUser} className="w-full bg-gray-600 hover:bg-gray-700 text-white font-bold py-3 px-4 rounded-lg transition-colors">
                    <span className="hidden lg:inline">Сменить пользователя</span>
                    <span className="lg:hidden">
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6 mx-auto"><path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21 3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" /></svg>
                    </span>
                </button>
            </div>
        </aside>
  
        <main className="flex-1 p-6 overflow-y-auto">
          {currentSelectedTable ? (
            <div>
              <button onClick={() => setSelectedTable(null)} className="flex items-center text-blue-400 hover:text-blue-300 mb-4">
                <BackIcon className="w-5 h-5 mr-2" />
                Назад к столам
              </button>
              <div className="bg-gray-800 rounded-lg p-6">
                <div className="flex justify-between items-center mb-6">
                  <h2 className="text-3xl font-bold">Стол: {currentSelectedTable.name}</h2>
                  <button onClick={() => setAddItemModalOpen(true)} className="flex items-center bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded-lg">
                    <PlusIcon className="w-5 h-5 mr-2" />
                    Добавить товар
                  </button>
                </div>
                <div className="space-y-2 mb-6">
                  {currentSelectedTable.orderItems.length === 0 ? (
                    <p className="text-gray-400">В заказе пока нет товаров.</p>
                  ) : (
                    currentSelectedTable.orderItems.map(item => (
                      <div key={item.product.id} className="flex justify-between items-center bg-gray-700 p-3 rounded-md">
                        <div>
                          <p className="font-semibold">{item.product.name}</p>
                          <p className="text-sm text-gray-400">{item.product.price} руб. / шт.</p>
                        </div>
                        <div className="flex items-center space-x-4">
                          <p className="font-bold w-24 text-right">{item.product.price * item.quantity} руб.</p>
                          <div className="flex items-center">
                            <button onClick={() => handleRemoveItemFromOrder(item.product.id)} className="text-gray-400 hover:text-white p-1 rounded-full hover:bg-gray-600 transition-colors">
                              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                                <path fillRule="evenodd" d="M5 10a1 1 0 011-1h8a1 1 0 110 2H6a1 1 0 01-1-1z" clipRule="evenodd" />
                              </svg>
                            </button>
                            <span className="font-mono text-lg w-8 text-center select-none">{item.quantity}</span>
                            <button onClick={() => handleAddItemToOrder(item.product)} className="text-gray-400 hover:text-white p-1 rounded-full hover:bg-gray-600 transition-colors">
                              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                                <path fillRule="evenodd" d="M10 5a1 1 0 011 1v3h3a1 1 0 110 2h-3v3a1 1 0 11-2 0v-3H6a1 1 0 110-2h3V6a1 1 0 011-1z" clipRule="evenodd" />
                              </svg>
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
                <div className="border-t border-gray-700 pt-4">
                    <div className="flex justify-between text-lg">
                        <span>Подытог:</span>
                        <span>{tableTotal.subtotal} руб.</span>
                    </div>
                    {currentSelectedTable.discount && (
                         <div className="flex justify-between text-lg text-yellow-400">
                            <span>Скидка ({currentSelectedTable.discount.type === 'percentage' ? `${currentSelectedTable.discount.value}%` : `${currentSelectedTable.discount.value} руб.`}):</span>
                            <span>- {tableTotal.discountAmount.toFixed(2)} руб.</span>
                            <button onClick={handleRemoveDiscount} className="text-red-500 hover:text-red-400 ml-2 text-xs">Удалить</button>
                        </div>
                    )}
                    <div className="flex justify-between text-2xl font-bold mt-2">
                        <span>Итого:</span>
                        <span>{tableTotal.total.toFixed(2)} руб.</span>
                    </div>
                </div>
                <div className="flex justify-end space-x-4 mt-6">
                    <button onClick={() => setDiscountModalOpen(true)} className="bg-yellow-600 hover:bg-yellow-700 text-white font-bold py-2 px-6 rounded-lg">Скидка</button>
                    <button
                      onClick={() => setCompleteOrderModalOpen(true)}
                      disabled={currentSelectedTable.orderItems.length === 0}
                      className="bg-green-600 hover:bg-green-700 disabled:bg-gray-600 disabled:cursor-not-allowed text-white font-bold py-2 px-6 rounded-lg flex items-center"
                    >
                      <CheckIcon className="w-5 h-5 mr-2" />
                      Завершить заказ
                    </button>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-3xl font-bold">Активные столы</h2>
                <button onClick={() => setAddTableModalOpen(true)} className="flex items-center bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded-lg">
                  <PlusIcon className="w-5 h-5 mr-2" />
                  Добавить стол
                </button>
              </div>
              {tables.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                  {tables.map(table => (
                      <div key={table.id} onClick={() => handleSelectTable(table)} className="bg-gray-800 p-6 rounded-lg cursor-pointer hover:bg-gray-700 border border-gray-700 hover:border-blue-500 transition-all">
                      <h3 className="text-xl font-bold mb-2">{table.name}</h3>
                      <p className="text-gray-400">Сумма: {calculateTotal(table.orderItems, table.discount).total.toFixed(2)} руб.</p>
                      <p className="text-xs text-gray-500 mt-2">Открыт: {new Date(table.createdAt).toLocaleTimeString()}</p>
                      </div>
                  ))}
                  </div>
              ) : (
                  <div className="text-center py-16">
                      <p className="text-gray-400 text-lg">Нет активных столов.</p>
                      <p className="text-gray-500">Нажмите "Добавить стол", чтобы начать.</p>
                  </div>
              )}
            </div>
          )}
        </main>
      </div>
  );
  
  const ManagerApp = () => (
     <div className="min-h-screen flex bg-gray-900 text-gray-200">
        <aside className="w-20 lg:w-64 bg-gray-900 border-r border-gray-800 p-4 flex flex-col">
            <h1 className="text-xl lg:text-3xl font-bold text-white mb-2"><span className="hidden lg:inline">Менеджер</span></h1>
            <p className="text-sm text-gray-400 mb-6 hidden lg:block">Роль: <span className="font-semibold text-white capitalize">{currentUserRole}</span></p>
            <nav className="flex flex-col space-y-2">
                 <button onClick={() => setView('waiters')} className={`flex items-center p-3 rounded-lg transition-colors ${view === 'waiters' ? 'bg-purple-600 text-white' : 'hover:bg-gray-800'}`}>
                    <UserGroupIcon className="h-6 w-6" />
                    <span className="ml-4 hidden lg:inline">Официанты</span>
                </button>
                <button onClick={() => setView('menu')} className={`flex items-center p-3 rounded-lg transition-colors ${view === 'menu' ? 'bg-purple-600 text-white' : 'hover:bg-gray-800'}`}>
                    <MenuIcon className="h-6 w-6" />
                    <span className="ml-4 hidden lg:inline">Меню</span>
                </button>
                <button onClick={() => setView('history')} className={`flex items-center p-3 rounded-lg transition-colors ${view === 'history' ? 'bg-purple-600 text-white' : 'hover:bg-gray-800'}`}>
                    <HistoryIcon className="h-6 w-6" />
                    <span className="ml-4 hidden lg:inline">Заказы (текущая смена)</span>
                </button>
                 <button onClick={() => setView('shift_history')} className={`flex items-center p-3 rounded-lg transition-colors ${view === 'shift_history' ? 'bg-purple-600 text-white' : 'hover:bg-gray-800'}`}>
                    <ClipboardListIcon className="h-6 w-6" />
                    <span className="ml-4 hidden lg:inline">История смен</span>
                </button>
            </nav>
            <div className="mt-auto space-y-2">
               <button onClick={handleSwitchUser} className="w-full bg-gray-600 hover:bg-gray-700 text-white font-bold py-3 px-4 rounded-lg transition-colors mb-2">
                 <span className="hidden lg:inline">Сменить пользователя</span>
                 <span className="lg:hidden">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6 mx-auto"><path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21 3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" /></svg>
                 </span>
               </button>
               <button onClick={() => setEndShiftKeyModalOpen(true)} className="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-3 px-4 rounded-lg transition-colors">
                    <span className="hidden lg:inline">Завершить смену</span>
                    <span className="lg:hidden">
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6 mx-auto"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15m3 0 3-3m0 0-3-3m3 3H9" /></svg>
                    </span>
                </button>
            </div>
        </aside>
  
        <main className="flex-1 p-6 overflow-y-auto">
          {view === 'waiters' ? (
             <div>
                <h2 className="text-3xl font-bold mb-6">Активные официанты (за смену)</h2>
                {activeWaiters.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {activeWaiters.map((name) => (
                      <div key={name} className="bg-gray-800 p-6 rounded-lg border border-gray-700">
                        <h3 className="text-xl font-bold text-purple-400">{name}</h3>
                        <p className="text-gray-300 mt-2">Завершено заказов: <span className="text-2xl font-bold text-white">{waiterStats[name] || 0}</span></p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-16">
                      <p className="text-gray-400 text-lg">Нет активных официантов в этой смене.</p>
                      <p className="text-gray-500">Вошедшие в систему официанты появятся здесь.</p>
                  </div>
                )}
             </div>
          ) : view === 'menu' ? (
            <div>
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-3xl font-bold">Управление меню</h2>
                <button onClick={() => setAddMenuModal({type: 'category'})} className="flex items-center bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded-lg">
                  <PlusIcon className="w-5 h-5 mr-2" />
                  Добавить категорию
                </button>
              </div>
              <div className="space-y-6">
                {menu.map(category => (
                  <div key={category.id} className="bg-gray-800 p-4 rounded-lg">
                    <div className="flex justify-between items-center mb-3">
                      <h3 className="text-xl font-semibold">{category.name}</h3>
                       <div className="flex items-center space-x-4">
                        {category.subcategories.length === 0 && (
                            <button onClick={() => setAddMenuModal({type: 'product', parentId: category.id})} className="text-blue-400 hover:text-blue-300 text-sm">Добавить продукт</button>
                        )}
                        {category.products.length === 0 && (
                            <button onClick={() => setAddMenuModal({type: 'subcategory', parentId: category.id})} className="text-blue-400 hover:text-blue-300 text-sm">Добавить подкатегорию</button>
                        )}
                         <button onClick={() => handleDeleteItem('category', category.id, category.name)} className="text-red-500 hover:text-red-400">
                           <TrashIcon className="w-5 h-5" />
                         </button>
                       </div>
                    </div>
                     {category.products.length > 0 && category.subcategories.length === 0 && (
                        <div className="space-y-1 pl-4 mb-2">
                            {category.products.map(prod => (
                                <div key={prod.id} className="flex justify-between items-center text-gray-400">
                                    <span>{prod.name}</span>
                                    <div className="flex items-center">
                                      <span>{prod.price} руб.</span>
                                      <button onClick={() => handleDeleteItem('product', prod.id, prod.name)} className="text-red-500 hover:text-red-400 ml-4">
                                          <TrashIcon className="w-4 h-4" />
                                      </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                     )}
                    {category.subcategories.length > 0 && <div className="space-y-3 pt-2 pl-4 border-l-2 border-gray-700">
                      {category.subcategories.map(sub => (
                         <div key={sub.id}>
                            <div className="flex justify-between items-center mb-2">
                              <h4 className="text-lg font-medium text-gray-300">{sub.name}</h4>
                               <div className="flex items-center space-x-2">
                                <button onClick={() => setAddMenuModal({type: 'product', parentId: sub.id})} className="text-blue-400 hover:text-blue-300 text-sm">Добавить продукт</button>
                                <button onClick={() => handleDeleteItem('subcategory', sub.id, sub.name)} className="text-red-500 hover:text-red-400">
                                  <TrashIcon className="w-5 h-5" />
                                </button>
                               </div>
                            </div>
                             <div className="space-y-1 pl-4">
                              {sub.products.map(prod => (
                                 <div key={prod.id} className="flex justify-between items-center text-gray-400">
                                  <span>{prod.name}</span>
                                  <div className="flex items-center">
                                    <span>{prod.price} руб.</span>
                                    <button onClick={() => handleDeleteItem('product', prod.id, prod.name)} className="text-red-500 hover:text-red-400 ml-4">
                                      <TrashIcon className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                         </div>
                      ))}
                    </div>}
                  </div>
                ))}
              </div>
            </div>
          ) : view === 'shift_history' ? (
              <div>
                   <h2 className="text-3xl font-bold mb-6">История смен</h2>
                   <div className="space-y-4">
                      {shiftHistory.length > 0 ? (
                          shiftHistory.map(shift => (
                              <div key={shift.id} className="bg-gray-800 rounded-lg">
                                  <div className="w-full flex justify-between items-center p-4 text-left">
                                      <div>
                                          <p className="font-bold text-lg">Смена от {new Date(shift.startTime).toLocaleString()}</p>
                                          <p className="text-sm text-gray-400">Длительность: {shift.duration} &bull; Выручка: {shift.totalRevenue.toFixed(2)} руб.</p>
                                      </div>
                                      <div className="flex items-center space-x-4">
                                         <button onClick={() => handleDeleteItem('shift', shift.id, `смену от ${new Date(shift.startTime).toLocaleString()}`)} className="text-red-500 hover:text-red-400">
                                           <TrashIcon className="w-5 h-5" />
                                         </button>
                                         <button onClick={() => setExpandedShiftId(expandedShiftId === shift.id ? null : shift.id)}>
                                           <svg xmlns="http://www.w3.org/2000/svg" className={`h-6 w-6 transition-transform ${expandedShiftId === shift.id ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                               <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                           </svg>
                                         </button>
                                      </div>
                                  </div>
                                  {expandedShiftId === shift.id && (
                                      <div className="p-4 border-t border-gray-700">
                                          <h4 className="font-semibold mb-2">Заказы за смену:</h4>
                                          {shift.orders.length > 0 ? shift.orders.map(order => (
                                             <div key={order.id} className="bg-gray-700 p-3 rounded-md mb-2">
                                                 <div className="flex justify-between">
                                                      <div>
                                                         <p className="font-bold">{order.tableName} ({order.waiterName})</p>
                                                         <p className="text-xs text-gray-400">{new Date(order.completedAt).toLocaleTimeString()}</p>
                                                      </div>
                                                      <p className="font-bold">{order.total.toFixed(2)} руб.</p>
                                                 </div>
                                             </div>
                                          )) : <p className="text-gray-400">Заказов за эту смену не было.</p>}
                                      </div>
                                  )}
                              </div>
                          ))
                      ) : (
                          <div className="text-center py-16">
                              <p className="text-gray-400 text-lg">История смен пуста.</p>
                              <p className="text-gray-500">Завершенные смены будут отображаться здесь.</p>
                          </div>
                      )}
                   </div>
              </div>
          ) : ( // view === 'history'
              <div>
                   <h2 className="text-3xl font-bold mb-6">Заказы (текущая смена)</h2>
                   <div className="space-y-4">
                      {orderHistory.length > 0 ? (
                          orderHistory.map(order => (
                              <div key={order.id} className="bg-gray-800 rounded-lg">
                                  <button onClick={() => setExpandedOrderId(expandedOrderId === order.id ? null : order.id)} className="w-full flex justify-between items-center p-4 text-left">
                                      <div>
                                          <p className="font-bold text-lg">{order.tableName} (Официант: {order.waiterName})</p>
                                          <p className="text-sm text-gray-400">{new Date(order.completedAt).toLocaleString()}</p>
                                      </div>
                                      <div className="flex items-center">
                                          <span className="text-xl font-bold mr-4">{order.total.toFixed(2)} руб.</span>
                                          <svg xmlns="http://www.w3.org/2000/svg" className={`h-6 w-6 transition-transform ${expandedOrderId === order.id ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                          </svg>
                                      </div>
                                  </button>
                                  {expandedOrderId === order.id && (
                                      <div className="p-4 border-t border-gray-700">
                                          <h4 className="font-semibold mb-2">Детали заказа:</h4>
                                          <div className="space-y-1 mb-4">
                                              {order.orderItems.map(item => (
                                                  <div key={item.product.id} className="flex justify-between text-gray-300">
                                                      <span>{item.product.name} ({item.quantity} шт.)</span>
                                                      <span>{item.product.price * item.quantity} руб.</span>
                                                  </div>
                                              ))}
                                          </div>
                                          <div className="border-t border-gray-600 pt-2">
                                              <div className="flex justify-between"><span>Подытог:</span><span>{order.subtotal} руб.</span></div>
                                              {order.discount && (
                                                  <div className="flex justify-between text-yellow-400">
                                                      <span>Скидка:</span><span>- {order.discountAmount.toFixed(2)} руб.</span>
                                                  </div>
                                              )}
                                              <div className="flex justify-between font-bold mt-1"><span>Итого:</span><span>{order.total.toFixed(2)} руб.</span></div>
                                          </div>
                                      </div>
                                  )}
                              </div>
                          ))
                      ) : (
                          <div className="text-center py-16">
                              <p className="text-gray-400 text-lg">История заказов за эту смену пуста.</p>
                              <p className="text-gray-500">Завершенные заказы будут отображаться здесь.</p>
                          </div>
                      )}
                   </div>
              </div>
          )}
        </main>
      </div>
  );

  let roleSelectionContent;
  switch (preShiftView) {
    case 'waiter_login':
      roleSelectionContent = (
        <div className="w-full max-w-md p-4">
          <h1 className="text-4xl font-bold text-white mb-4 text-center">Вход для официанта</h1>
          <form className="w-full" onSubmit={(e) => {
            e.preventDefault();
            const name = (e.currentTarget.elements.namedItem('waiterName') as HTMLInputElement).value;
            handleWaiterLogin(name);
          }}>
            <input type="text" name="waiterName" placeholder="Например, 'Алексей'" className="w-full bg-gray-700 border border-gray-600 rounded-md p-3 text-white mb-4 text-lg" required autoFocus />
            <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-lg text-lg">Войти</button>
          </form>
          <button onClick={() => setPreShiftView('role_selection')} className="mt-6 text-gray-400 hover:text-white w-full text-center">Назад к выбору роли</button>
        </div>
      );
      break;
    case 'manager_login':
      roleSelectionContent = (
          <div className="w-full max-w-md p-4">
              <h1 className="text-4xl font-bold text-white mb-4 text-center">Вход для менеджера</h1>
              <form className="w-full" onSubmit={(e) => {
                  e.preventDefault();
                  const key = (e.currentTarget.elements.namedItem('managerKey') as HTMLInputElement).value;
                  handleManagerLogin(key);
              }}>
                  <p className="text-gray-400 mb-4 text-center">Введите ваш ключ доступа.</p>
                  <input
                    type="password"
                    name="managerKey"
                    placeholder="Ключ доступа"
                    className="w-full bg-gray-700 border border-gray-600 rounded-md p-3 text-white mb-2 text-lg"
                    required
                    autoFocus
                  />
                  {managerKeyError && <p className="text-red-500 text-sm mb-4">{managerKeyError}</p>}
                  <button type="submit" className="w-full bg-purple-600 hover:bg-purple-700 text-white font-bold py-3 px-4 rounded-lg mt-2 text-lg">Войти</button>
              </form>
              <button onClick={() => setPreShiftView('role_selection')} className="mt-6 text-gray-400 hover:text-white w-full text-center">Назад к выбору роли</button>
          </div>
      );
      break;
    case 'role_selection':
    default:
      roleSelectionContent = (
        <div className="text-center">
          <img src={logo} alt="Логотип" className="w-24 h-24 mb-6 mx-auto" />
          <h1 className="text-5xl font-bold text-white mb-4">Выберите роль</h1>
          <p className="text-xl text-gray-400 mb-8">Кто вы?</p>
          <div className="flex space-x-4">
            <button onClick={() => setPreShiftView('waiter_login')} className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-8 rounded-lg text-lg transition-transform transform hover:scale-105">
              Официант
            </button>
            <button onClick={() => setPreShiftView('manager_login')} className="bg-purple-600 hover:bg-purple-700 text-white font-bold py-3 px-8 rounded-lg text-lg transition-transform transform hover:scale-105">
              Менеджер
            </button>
          </div>
        </div>
      );
      break;
  }
  
  return (
    <>
      {!shiftActive ? (
        <div className="min-h-screen flex flex-col justify-center items-center bg-gray-900">
          <HistoryIcon className="w-20 h-20 text-gray-500 mb-6"/>
          <h1 className="text-5xl font-bold text-white mb-4">Смена неактивна</h1>
          <p className="text-xl text-gray-400 mb-8">Нажмите, чтобы начать новый рабочий день.</p>
          <button onClick={() => setStartShiftModalOpen(true)} className="bg-green-600 hover:bg-green-700 text-white font-bold py-4 px-10 rounded-lg text-2xl transition-transform transform hover:scale-105">
            Начать смену
          </button>
        </div>
      ) : currentUserRole ? (
        currentUserRole === 'waiter' ? WaiterApp() : ManagerApp()
      ) : (
        <div className="min-h-screen flex flex-col items-center bg-gray-900">
          <header className="w-full p-4 bg-gray-800 shadow-lg flex justify-between items-center sticky top-0 z-10">
            <div className="text-left">
              <h2 className="text-xl font-bold text-green-400">Смена активна</h2>
              <p className="text-gray-400 text-sm">Длительность:</p>
            </div>
            <div className="text-3xl font-mono bg-gray-900 text-white p-3 rounded-md shadow-inner">{shiftDuration}</div>
            <button onClick={() => setEndShiftKeyModalOpen(true)} className="bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-4 rounded-lg">
              Завершить смену
            </button>
          </header>
          <main className="flex-grow flex items-center justify-center w-full">
            {roleSelectionContent}
          </main>
        </div>
      )}

      {/* --- Модальные окна --- */}
      <Modal title="Начать новую смену?" isOpen={startShiftModalOpen} onClose={() => setStartShiftModalOpen(false)}>
        <p className="mb-6">Вся статистика и активные столы будут сброшены. Вы уверены?</p>
        <div className="flex justify-end space-x-4">
            <button onClick={() => setStartShiftModalOpen(false)} className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded-lg">Отмена</button>
            <button onClick={handleConfirmStartShift} className="bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded-lg">Начать смену</button>
        </div>
      </Modal>

      <Modal title="Завершение смены" isOpen={endShiftKeyModalOpen} onClose={() => { setEndShiftKeyModalOpen(false); setManagerKeyError(null); }}>
          <form onSubmit={(e) => {
            e.preventDefault();
            const key = (e.currentTarget.elements.namedItem('managerKey') as HTMLInputElement).value;
            handleConfirmEndShift(key);
          }}>
            <p className="text-gray-300 mb-4">Для завершения смены введите ключ менеджера.</p>
            <input
              type="password"
              name="managerKey"
              placeholder="Ключ доступа"
              className="w-full bg-gray-700 border border-gray-600 rounded-md p-3 text-white mb-2 text-lg"
              required
              autoFocus
            />
            {managerKeyError && <p className="text-red-500 text-sm mb-4">{managerKeyError}</p>}
            <div className="flex justify-end space-x-4 mt-4">
              <button type="button" onClick={() => { setEndShiftKeyModalOpen(false); setManagerKeyError(null); }} className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded-lg">Отмена</button>
              <button type="submit" className="bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-4 rounded-lg">Завершить</button>
            </div>
          </form>
      </Modal>

      <Modal title="Добавить новый стол" isOpen={addTableModalOpen} onClose={() => setAddTableModalOpen(false)}>
        <form onSubmit={(e) => {
            e.preventDefault();
            const name = (e.currentTarget.elements.namedItem('tableName') as HTMLInputElement).value;
            if (name) handleAddTable(name);
        }}>
            <input type="text" name="tableName" placeholder="Название стола, например, 'Стол 5'" className="w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-white mb-4" required autoFocus/>
            <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded-lg">Добавить</button>
        </form>
      </Modal>

       <Modal title="Добавить товар в заказ" isOpen={addItemModalOpen} onClose={() => setAddItemModalOpen(false)}>
          <div className="max-h-96 overflow-y-auto">
            {menu.map(category => (
                <div key={category.id} className="mb-4">
                    <h3 className="text-lg font-semibold text-gray-300 border-b border-gray-700 pb-1 mb-2">{category.name}</h3>
                    <div className="space-y-1 mt-1 pl-2 mb-2">
                        {category.products.map(product => (
                            <button key={product.id} onClick={() => handleAddItemToOrder(product)} className="w-full text-left flex justify-between p-2 rounded-md hover:bg-blue-600 transition-colors">
                                <span>{product.name}</span>
                                <span>{product.price} руб.</span>
                            </button>
                        ))}
                    </div>
                    {category.subcategories.map(sub => (
                        <div key={sub.id} className="pl-2 mb-2">
                             <h4 className="text-md font-medium text-gray-400">{sub.name}</h4>
                             <div className="space-y-1 mt-1">
                                {sub.products.map(product => (
                                    <button key={product.id} onClick={() => handleAddItemToOrder(product)} className="w-full text-left flex justify-between p-2 rounded-md hover:bg-blue-600 transition-colors">
                                        <span>{product.name}</span>
                                        <span>{product.price} руб.</span>
                                    </button>
                                ))}
                             </div>
                        </div>
                    ))}
                </div>
            ))}
          </div>
       </Modal>
       
       {/* ИЗМЕНЕННОЕ МОДАЛЬНОЕ ОКНО */}
       <Modal 
          title="Применить скидку" 
          isOpen={discountModalOpen} 
          onClose={() => { 
            setDiscountModalOpen(false); 
            setDiscountError(null); // Очищаем ошибку при закрытии
          }}
        >
          <form onSubmit={(e) => {
            e.preventDefault();
            const type = (e.currentTarget.elements.namedItem('discountType') as HTMLSelectElement).value as DiscountType;
            const value = parseFloat((e.currentTarget.elements.namedItem('discountValue') as HTMLInputElement).value);
            if (!isNaN(value) && value > 0) handleApplyDiscount(type, value);
          }}>
            <select name="discountType" className="w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-white mb-4">
              <option value="percentage">Процент (%)</option>
              <option value="fixed">Фиксированная (руб.)</option>
            </select>
            <input type="number" name="discountValue" placeholder="Значение скидки" min="0" step="any" className="w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-white mb-4" required autoFocus />
            
            {/* Отображение ошибки */}
            {discountError && <p className="text-red-500 text-sm mb-4">{discountError}</p>}
            
            <button type="submit" className="w-full bg-yellow-600 hover:bg-yellow-700 text-white font-bold py-2 px-4 rounded-lg">Применить</button>
          </form>
       </Modal>
       
       <Modal title="Подтверждение" isOpen={completeOrderModalOpen} onClose={() => setCompleteOrderModalOpen(false)}>
            <p className="mb-6">Вы уверены, что хотите завершить и закрыть заказ для стола "{currentSelectedTable?.name}"?</p>
            <div className="flex justify-end space-x-4">
                <button onClick={() => setCompleteOrderModalOpen(false)} className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded-lg">Отмена</button>
                <button onClick={handleCompleteOrder} className="bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded-lg">Подтвердить</button>
            </div>
       </Modal>

       <Modal 
        title={addMenuModal?.type === 'category' ? 'Новая категория' : addMenuModal?.type === 'subcategory' ? 'Новая подкатегория' : 'Новый продукт'}
        isOpen={!!addMenuModal} 
        onClose={() => setAddMenuModal(null)}>
        <form onSubmit={(e) => {
            e.preventDefault();
            const name = (e.currentTarget.elements.namedItem('itemName') as HTMLInputElement).value;
            const priceEl = e.currentTarget.elements.namedItem('itemPrice') as HTMLInputElement;
            const price = priceEl ? parseFloat(priceEl.value) : undefined;
            if (name) handleAddMenuItem(name, price);
        }}>
            <input type="text" name="itemName" placeholder="Название" className="w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-white mb-4" required autoFocus/>
            {addMenuModal?.type === 'product' && (
                <input type="number" name="itemPrice" placeholder="Цена" min="0" step="any" className="w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-white mb-4" required />
            )}
            <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded-lg">Добавить</button>
        </form>
      </Modal>

      <Modal 
        title="Подтвердите удаление" 
        isOpen={!!deleteConfirmation} 
        onClose={() => setDeleteConfirmation(null)}
      >
        <p className="mb-6">
          Вы уверены, что хотите удалить "{deleteConfirmation?.name}"? Это действие необратимо.
        </p>
        <div className="flex justify-end space-x-4">
          <button onClick={() => setDeleteConfirmation(null)} className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded-lg">Отмена</button>
          <button onClick={handleConfirmDelete} className="bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-4 rounded-lg">Удалить</button>
        </div>
      </Modal>
    </>
  );
}