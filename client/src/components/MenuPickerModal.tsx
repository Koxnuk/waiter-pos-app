import React, { useMemo, useState, useEffect } from 'react';
import type { Category, OrderItem, Product, Subcategory } from '../types';
import Modal from './Modal';
import { BackIcon } from './icons';

interface MenuPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  menu: Category[];
  currency: string;
  orderItems: OrderItem[];
  onAddProduct: (product: Product) => void;
  onRemoveProduct: (productId: string) => void;
}

function getTileMeta(name: string): { emoji: string; accent: string } {
  const n = name.toLowerCase();
  if (n.includes('кальян'))
    return { emoji: '💨', accent: 'from-purple-600/25 to-fuchsia-600/10 border-purple-500/40 hover:border-purple-400' };
  if (n.includes('крепк'))
    return { emoji: '🔥', accent: 'from-red-600/25 to-orange-600/10 border-red-500/40 hover:border-red-400' };
  if (n.includes('средн'))
    return { emoji: '💨', accent: 'from-amber-600/25 to-yellow-600/10 border-amber-500/40 hover:border-amber-400' };
  if (n.includes('лёгк') || n.includes('легк') || n.includes('слаб'))
    return { emoji: '🌿', accent: 'from-emerald-600/25 to-teal-600/10 border-emerald-500/40 hover:border-emerald-400' };
  if (n.includes('алког'))
    return { emoji: '🍸', accent: 'from-rose-600/25 to-pink-600/10 border-rose-500/40 hover:border-rose-400' };
  if (n.includes('безалког') || n.includes('холод'))
    return { emoji: '🧊', accent: 'from-cyan-600/25 to-sky-600/10 border-cyan-500/40 hover:border-cyan-400' };
  if (n.includes('горяч') && (n.includes('напит') || n.includes('чай') || n.includes('кофе') || n === 'горячие'))
    return { emoji: '☕', accent: 'from-amber-700/25 to-orange-700/10 border-amber-500/40 hover:border-amber-400' };
  if (n.includes('напит'))
    return { emoji: '🍹', accent: 'from-sky-600/25 to-blue-600/10 border-sky-500/40 hover:border-sky-400' };
  if (n.includes('закуск'))
    return { emoji: '🥗', accent: 'from-lime-600/25 to-green-600/10 border-lime-500/40 hover:border-lime-400' };
  if (n.includes('суп'))
    return { emoji: '🍲', accent: 'from-orange-600/25 to-amber-600/10 border-orange-500/40 hover:border-orange-400' };
  if (n.includes('десерт'))
    return { emoji: '🍰', accent: 'from-pink-600/25 to-rose-600/10 border-pink-500/40 hover:border-pink-400' };
  if (n.includes('кухн') || n.includes('блюд') || n.includes('горячее'))
    return { emoji: '🍽️', accent: 'from-orange-600/25 to-red-600/10 border-orange-500/40 hover:border-orange-400' };
  return { emoji: '✨', accent: 'from-blue-600/20 to-indigo-600/10 border-gray-600 hover:border-blue-400' };
}

export default function MenuPickerModal({
  isOpen,
  onClose,
  menu,
  currency,
  orderItems,
  onAddProduct,
  onRemoveProduct,
}: MenuPickerModalProps) {
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [selectedSubcategoryId, setSelectedSubcategoryId] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (isOpen) {
      setSelectedCategoryId(null);
      setSelectedSubcategoryId(null);
      setSearch('');
    }
  }, [isOpen]);

  const qtyByProductId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of orderItems) {
      map[item.product.id] = item.quantity;
    }
    return map;
  }, [orderItems]);

  const selectedCategory: Category | null = useMemo(
    () => menu.find((c) => c.id === selectedCategoryId) || null,
    [menu, selectedCategoryId]
  );

  const selectedSubcategory: Subcategory | null = useMemo(
    () =>
      selectedCategory?.subcategories.find((s) => s.id === selectedSubcategoryId) || null,
    [selectedCategory, selectedSubcategoryId]
  );

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ product: Product; path: string }> = [];
    for (const cat of menu) {
      for (const prod of cat.products) {
        if (prod.name.toLowerCase().includes(q)) {
          results.push({ product: prod, path: cat.name });
        }
      }
      for (const sub of cat.subcategories) {
        for (const prod of sub.products) {
          if (prod.name.toLowerCase().includes(q)) {
            results.push({ product: prod, path: `${cat.name} → ${sub.name}` });
          }
        }
      }
    }
    return results;
  }, [menu, search]);

  const renderProductTile = (product: Product, subtitle?: string) => {
    const qty = qtyByProductId[product.id] || 0;
    return (
      <div
        key={product.id}
        className={`rounded-xl border p-3.5 transition-all flex flex-col justify-between gap-2 ${
          qty > 0
            ? 'bg-blue-950/50 border-blue-500/70 shadow-md shadow-blue-900/20'
            : 'bg-gray-900/70 border-gray-700 hover:border-gray-500'
        }`}
      >
        <button
          type="button"
          onClick={() => onAddProduct(product)}
          className="text-left w-full"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="font-semibold text-white text-sm sm:text-base leading-snug">
              {product.name}
            </span>
            {qty > 0 && (
              <span className="shrink-0 bg-blue-600 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                ×{qty}
              </span>
            )}
          </div>
          {subtitle && <p className="text-xs text-gray-400 mt-1">{subtitle}</p>}
        </button>

        <div className="flex items-center justify-between pt-2 border-t border-gray-700/60">
          <span className="font-bold text-blue-300 text-sm">
            {product.price} {currency}
          </span>
          <div className="flex items-center gap-1.5">
            {qty > 0 && (
              <button
                type="button"
                onClick={() => onRemoveProduct(product.id)}
                className="w-8 h-8 rounded-lg bg-gray-700 hover:bg-gray-600 text-white font-bold flex items-center justify-center"
              >
                −
              </button>
            )}
            <button
              type="button"
              onClick={() => onAddProduct(product)}
              className="px-3 h-8 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm flex items-center justify-center"
            >
              + Добавить
            </button>
          </div>
        </div>
      </div>
    );
  };

  const handleBack = () => {
    if (selectedSubcategory) {
      setSelectedSubcategoryId(null);
    } else if (selectedCategory) {
      setSelectedCategoryId(null);
    }
  };

  const totalItemsInOrder = orderItems.reduce((sum, i) => sum + i.quantity, 0);

  return (
    <Modal
      title="Выбор из меню"
      isOpen={isOpen}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Search Bar */}
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Быстрый поиск блюда, напитка или вкуса..."
          className="w-full bg-gray-900 border border-gray-600 focus:border-blue-500 focus:outline-none rounded-xl px-3.5 py-2.5 text-white text-sm"
        />

        {/* Breadcrumbs */}
        {!search.trim() && (selectedCategory || selectedSubcategory) && (
          <div className="flex items-center justify-between gap-2 bg-gray-900/70 border border-gray-700 rounded-xl px-3 py-2">
            <div className="flex items-center flex-wrap gap-1.5 text-sm">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategoryId(null);
                  setSelectedSubcategoryId(null);
                }}
                className="text-blue-400 hover:text-blue-300 font-medium"
              >
                Меню
              </button>
              {selectedCategory && (
                <>
                  <span className="text-gray-500">/</span>
                  <button
                    type="button"
                    onClick={() => setSelectedSubcategoryId(null)}
                    className={
                      selectedSubcategory
                        ? 'text-blue-400 hover:text-blue-300 font-medium'
                        : 'text-white font-semibold'
                    }
                  >
                    {selectedCategory.name}
                  </button>
                </>
              )}
              {selectedSubcategory && (
                <>
                  <span className="text-gray-500">/</span>
                  <span className="text-white font-semibold">
                    {selectedSubcategory.name}
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={handleBack}
              className="flex items-center text-xs bg-gray-700 hover:bg-gray-600 text-white px-2.5 py-1.5 rounded-lg shrink-0"
            >
              <BackIcon className="w-3.5 h-3.5 mr-1" />
              Назад
            </button>
          </div>
        )}

        {/* Content Area */}
        {search.trim() ? (
          searchResults.length === 0 ? (
            <p className="text-gray-400 text-center py-10">Ничего не найдено</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {searchResults.map(({ product, path }) => renderProductTile(product, path))}
            </div>
          )
        ) : !selectedCategory ? (
          /* Level 1: Categories Grid */
          <div className="grid grid-cols-2 gap-3">
            {menu.map((cat) => {
              const meta = getTileMeta(cat.name);
              const subCount = cat.subcategories.length;
              const prodCount =
                cat.products.length +
                cat.subcategories.reduce((acc, s) => acc + s.products.length, 0);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className={`bg-gradient-to-br ${meta.accent} border rounded-2xl p-4 sm:p-5 text-left transition-all active:scale-[0.98] flex flex-col justify-between min-h-[112px]`}
                >
                  <span className="text-3xl mb-2">{meta.emoji}</span>
                  <div>
                    <p className="font-bold text-white text-base sm:text-lg leading-tight">
                      {cat.name}
                    </p>
                    <p className="text-xs text-gray-300/80 mt-1">
                      {subCount > 0 ? `${subCount} разд. · ` : ''}
                      {prodCount} поз.
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        ) : selectedCategory.subcategories.length > 0 && !selectedSubcategory ? (
          /* Level 2: Subcategories Grid */
          <div className="grid grid-cols-2 gap-3">
            {selectedCategory.subcategories.map((sub) => {
              const meta = getTileMeta(sub.name);
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setSelectedSubcategoryId(sub.id)}
                  className={`bg-gradient-to-br ${meta.accent} border rounded-2xl p-4 sm:p-5 text-left transition-all active:scale-[0.98] flex flex-col justify-between min-h-[104px]`}
                >
                  <span className="text-2xl sm:text-3xl mb-2">{meta.emoji}</span>
                  <div>
                    <p className="font-bold text-white text-base sm:text-lg leading-tight">
                      {sub.name}
                    </p>
                    <p className="text-xs text-gray-300/80 mt-1">
                      {sub.products.length} поз.
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          /* Level 3: Products / Flavors Grid */
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(selectedSubcategory ? selectedSubcategory.products : selectedCategory.products).map(
              (product) => renderProductTile(product)
            )}
          </div>
        )}

        {/* Footer */}
        <div className="pt-3 border-t border-gray-700 flex items-center justify-between">
          <span className="text-xs sm:text-sm text-gray-400">
            В заказе позиций: <strong className="text-white">{totalItemsInOrder}</strong>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="bg-green-600 hover:bg-green-700 text-white font-bold px-5 py-2 rounded-xl text-sm"
          >
            Готово
          </button>
        </div>
      </div>
    </Modal>
  );
}
