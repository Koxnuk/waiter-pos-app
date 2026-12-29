export interface Product {
  id: string;
  name: string;
  price: number;
}

export interface Subcategory {
  id: string;
  name: string;
  products: Product[];
}

export interface Category {
  id: string;
  name: string;
  subcategories: Subcategory[];
  products: Product[];
}

export interface OrderItem {
  product: Product;
  quantity: number;
}

export type DiscountType = 'percentage' | 'fixed';
export type PaymentMethod = 'cash' | 'card';

export interface Discount {
  type: DiscountType;
  value: number;
}

export interface Table {
  id: string;
  name: string;
  orderItems: OrderItem[];
  discount: Discount | null;
  createdAt: number;
}

export type Role = 'waiter' | 'manager';

export interface CompletedOrder {
  id: string;
  tableName: string;
  orderItems: OrderItem[];
  discount: Discount | null;
  subtotal: number;
  total: number;
  discountAmount: number;
  paymentMethod?: PaymentMethod;
  completedAt: number;
  waiterName: string;
}

export interface ShiftHistoryEntry {
  id: string;
  startTime: number;
  endTime: number;
  duration: string;
  orders: CompletedOrder[];
  totalRevenue: number;
  waiters: string[];
}

export interface VenueInfo {
  slug: string;
  name: string;
  currency: string;
  status: 'active' | 'suspended';
  plan: 'trial' | 'pro';
  expiresAt: number;
  isExpired: boolean;
}

export interface VenueSummary extends VenueInfo {
  createdAt: number;
  stats: {
    shiftActive: boolean;
    activeTables: number;
    activeWaiters: number;
    completedShifts: number;
    totalRevenue: number;
  };
}
