import { createContext } from 'react';
import type { User } from '@supabase/supabase-js';
import type { Product, CartItem, ActivityLog, ViewMode, MobileView } from '../types';

export interface ToastInfo {
  id: string;
  message: string;
  type: 'success' | 'info' | 'sale';
}

export interface NewProductInput extends Omit<Product, 'id' | 'variants'> {
  sizes?: { sizeLabel: string; stockQty: number; priceOverride?: number | null }[];
}

export interface BoutiqueContextType {
  products: Product[];
  isLoadingProducts: boolean;
  cart: CartItem[];
  isCartOpen: boolean;
  activityLogs: ActivityLog[];
  viewMode: ViewMode;
  mobileView: MobileView;
  lastUpdatedProductId: string | null;
  activeSaleNotice: string | null;
  toasts: ToastInfo[];

  // Owner Auth State
  user: User | null;
  isAuthLoading: boolean;
  signInOwner: (email: string, password: string) => Promise<{ error: string | null }>;
  signOutOwner: () => Promise<void>;

  // Calculations
  cartCount: number;
  cartTotal: number;
  cartOriginalTotal: number;
  cartSavings: number;
  activeDiscountCount: number;

  // Product & Admin Operations (Supabase-backed)
  updateBasePrice: (id: string, newPrice: number) => Promise<void>;
  updateDiscount: (id: string, discountPercentage: number) => Promise<void>;
  applyStorewideDiscount: (discountPercentage: number) => Promise<void>;
  resetAllDiscounts: () => Promise<void>;
  toggleStock: (id: string) => Promise<void>;
  updateVariantStock: (variantId: string, stockQty: number) => Promise<void>;
  uploadProductImage: (file: File) => Promise<string>;
  addProduct: (product: NewProductInput) => Promise<void>;
  deleteProduct: (id: string) => Promise<void>;
  refreshProducts: () => Promise<void>;

  // Cart Operations
  addToCart: (product: Product, size?: string) => void;
  removeFromCart: (productId: string, size: string) => void;
  updateCartQuantity: (productId: string, size: string, quantity: number) => void;
  clearCart: () => void;
  setIsCartOpen: (open: boolean) => void;

  // UI View Controls
  setViewMode: (mode: ViewMode) => void;
  setMobileView: (view: MobileView) => void;
  showToast: (message: string, type?: 'success' | 'info' | 'sale') => void;
  dismissToast: (id: string) => void;
}

export const BoutiqueContext = createContext<BoutiqueContextType | undefined>(undefined);
