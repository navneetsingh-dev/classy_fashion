import { createContext } from 'react';
import type { User } from '@supabase/supabase-js';
import type { Product, CartItem, ActivityLog } from '../types';

export interface ToastInfo {
  id: string;
  message: string;
  type: 'success' | 'info' | 'sale';
}

export interface NewProductSizeInput {
  sizeLabel: string;
  stockQty: number;
  priceOverride?: number | null;
}

export interface NewProductInput {
  name: string;
  basePrice: number;
  discountPercentage: number;
  category: string;
  imageUrl: string;
  inStock: boolean;
  description?: string;
  fabric?: string;
  sizes?: NewProductSizeInput[];
}

export interface BoutiqueContextType {
  products: Product[];
  isLoadingProducts: boolean;
  cart: CartItem[];
  isCartOpen: boolean;
  activityLogs: ActivityLog[];
  viewMode: 'split' | 'storefront' | 'admin';
  mobileView: 'storefront' | 'admin';
  lastUpdatedProductId: string | null;
  activeSaleNotice: string | null;
  toasts: ToastInfo[];
  user: User | null;
  isAuthLoading: boolean;
  wishlist: string[];
  toggleWishlist: (productId: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInOwner: (email: string, password: string) => Promise<{ error: string | null }>;
  signOutOwner: () => Promise<void>;
  cartCount: number;
  cartTotal: number;
  cartOriginalTotal: number;
  cartSavings: number;
  activeDiscountCount: number;
  updateBasePrice: (id: string, newPrice: number) => Promise<void>;
  updateDiscount: (id: string, discountPercentage: number) => Promise<void>;
  applyStorewideDiscount: (discountPercentage: number) => Promise<void>;
  resetAllDiscounts: () => Promise<void>;
  toggleStock: (id: string) => Promise<void>;
  updateVariantStock: (variantId: string, stockQty: number) => Promise<void>;
  uploadProductImage: (file: File) => Promise<string>;
  addProduct: (productData: NewProductInput) => Promise<void>;
  deleteProduct: (id: string) => Promise<void>;
  refreshProducts: () => Promise<void>;
  addToCart: (product: Product, size?: string) => void;
  removeFromCart: (productId: string, size: string) => void;
  updateCartQuantity: (productId: string, size: string, quantity: number) => void;
  clearCart: () => void;
  setIsCartOpen: (open: boolean) => void;
  setViewMode: (mode: 'split' | 'storefront' | 'admin') => void;
  setMobileView: (view: 'storefront' | 'admin') => void;
  showToast: (message: string, type?: 'success' | 'info' | 'sale') => void;
  dismissToast: (id: string) => void;
}

export const BoutiqueContext = createContext<BoutiqueContextType | undefined>(undefined);