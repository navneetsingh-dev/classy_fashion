import { useState, useEffect, useCallback, useMemo } from 'react';
import type { ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import type { Product, ProductVariant, CartItem, RawCartItem, ActivityLog } from '../types';
import { calculateDiscountedPrice } from '../utils/pricing';
import { supabase } from '../lib/supabaseClient';
import { BoutiqueContext } from './boutiqueContextInstance';
import type { ToastInfo, NewProductInput } from './boutiqueContextInstance';

interface DbProductVariant {
  id: string;
  product_id: string;
  size_label: string;
  stock_qty: number;
  price_override: number | null;
}

interface DbProduct {
  id: string;
  name: string;
  base_price: number;
  discount_percentage: number;
  category: string;
  image_url: string;
  in_stock: boolean;
  created_at?: string;
  product_variants?: DbProductVariant[];
}

interface DbCartRow {
  product_id: string;
  size: string;
  quantity: number;
}

interface DbWishlistRow {
  product_id: string;
}

const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Free Size'];

const mapDbProduct = (row: DbProduct): Product => {
  const variants: ProductVariant[] = (row.product_variants ?? [])
    .map((v) => ({
      id: v.id,
      productId: v.product_id,
      sizeLabel: v.size_label,
      stockQty: v.stock_qty,
      priceOverride: v.price_override,
    }))
    .sort((a, b) => {
      const idxA = SIZE_ORDER.indexOf(a.sizeLabel);
      const idxB = SIZE_ORDER.indexOf(b.sizeLabel);
      if (idxA === -1 && idxB === -1) return a.sizeLabel.localeCompare(b.sizeLabel);
      if (idxA === -1) return 1;
      if (idxB === -1) return -1;
      return idxA - idxB;
    });

  return {
    id: row.id,
    name: row.name,
    basePrice: Number(row.base_price),
    discountPercentage: row.discount_percentage ?? 0,
    category: row.category,
    imageUrl: row.image_url,
    description: `${row.category} handcrafted piece from our boutique collection.`,
    fabric: 'Premium Tailored Weave',
    inStock: row.in_stock,
    variants,
  };
};

export const BoutiqueProvider = ({ children }: { children: ReactNode }) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState<boolean>(true);
  const [user, setUser] = useState<User | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [wishlist, setWishlist] = useState<string[]>([]);

  const [rawCart, setRawCart] = useState<RawCartItem[]>(() => {
    try {
      const saved = localStorage.getItem('classy_tailors_cart_v2');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [];
  });

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'split' | 'storefront' | 'admin'>('storefront');
  const [mobileView, setMobileView] = useState<'storefront' | 'admin'>('storefront');
  const [lastUpdatedProductId, setLastUpdatedProductId] = useState<string | null>(null);
  const [activeSaleNotice, setActiveSaleNotice] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastInfo[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([
    {
      id: 'init-1',
      message: 'Connected to live boutique cloud database.',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      type: 'system',
    },
  ]);

  const addLog = useCallback((message: string, type: ActivityLog['type']) => {
    const newLog: ActivityLog = {
      id: `${Date.now()}-${Math.random()}`,
      message,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      type,
    };
    setActivityLogs((prev) => [newLog, ...prev.slice(0, 49)]);
  }, []);

  const showToast = useCallback((message: string, type: 'success' | 'info' | 'sale' = 'info') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Sync signed-in customer's cart & wishlist from Supabase
  const syncUserCustomerData = useCallback(async (userId: string) => {
    const [{ data: dbCart }, { data: dbWishlist }] = await Promise.all([
      supabase
        .from('customer_cart_items')
        .select('product_id, size, quantity')
        .eq('user_id', userId),
      supabase
        .from('customer_wishlist')
        .select('product_id')
        .eq('user_id', userId),
    ]);

    if (dbWishlist) {
      setWishlist((dbWishlist as DbWishlistRow[]).map((row) => row.product_id));
    }

    if (dbCart && dbCart.length > 0) {
      const mappedCart: RawCartItem[] = (dbCart as DbCartRow[]).map((row) => ({
        productId: row.product_id,
        size: row.size,
        quantity: row.quantity,
      }));
      setRawCart(mappedCart);
    }
  }, []);

  // Fetch products + joined product_variants from Supabase
  const refreshProducts = useCallback(async () => {
    const { data, error } = await supabase
      .from('products')
      .select('*, product_variants(*)')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Failed to fetch products:', error.message);
      showToast('Could not load catalog from server.', 'info');
    } else if (data) {
      setProducts((data as DbProduct[]).map(mapDbProduct));
    }
    setIsLoadingProducts(false);
  }, [showToast]);

  // Initial load + Realtime subscriptions
  useEffect(() => {
    refreshProducts();

    const channel = supabase
      .channel('boutique-live-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'products' },
        (payload) => {
          const changedId = (payload.new as { id?: string })?.id ?? (payload.old as { id?: string })?.id ?? null;
          if (changedId) {
            setLastUpdatedProductId(changedId);
            setTimeout(() => setLastUpdatedProductId(null), 2500);
          }
          refreshProducts();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'product_variants' },
        () => {
          refreshProducts();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [refreshProducts]);

  // Supabase Auth Session Listener
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      const currentUser = session?.user ?? null;
      setUser(currentUser);
      setIsAuthLoading(false);
      if (currentUser) {
        syncUserCustomerData(currentUser.id);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const currentUser = session?.user ?? null;
      setUser(currentUser);
      setIsAuthLoading(false);
      if (currentUser) {
        syncUserCustomerData(currentUser.id);
      } else {
        setWishlist([]);
      }
    });

    return () => subscription.unsubscribe();
  }, [syncUserCustomerData]);

  const signInWithGoogle = useCallback(async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    });
    if (error) {
      showToast(`Google sign-in failed: ${error.message}`, 'info');
    }
  }, [showToast]);

  const signInOwner = useCallback(
    async (email: string, password: string) => {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        return { error: error.message };
      }
      addLog(`Owner signed in (${email})`, 'system');
      showToast('Owner dashboard unlocked', 'success');
      return { error: null };
    },
    [addLog, showToast]
  );

  const signOutOwner = useCallback(async () => {
    await supabase.auth.signOut();
    setViewMode('storefront');
    setMobileView('storefront');
    addLog('Signed out', 'system');
    showToast('Signed out', 'info');
  }, [addLog, showToast]);

  // Toggle wishlist item and sync with Supabase when signed in
  const toggleWishlist = useCallback(
    async (productId: string) => {
      const exists = wishlist.includes(productId);
      setWishlist((prev) =>
        exists ? prev.filter((id) => id !== productId) : [...prev, productId]
      );

      if (!user) {
        showToast(exists ? 'Removed from saved items' : 'Saved to wishlist', 'info');
        return;
      }

      if (exists) {
        await supabase
          .from('customer_wishlist')
          .delete()
          .eq('user_id', user.id)
          .eq('product_id', productId);
        showToast('Removed from saved items', 'info');
      } else {
        await supabase
          .from('customer_wishlist')
          .upsert({ user_id: user.id, product_id: productId }, { onConflict: 'user_id,product_id' });
        showToast('Saved to wishlist', 'success');
      }
    },
    [wishlist, user, showToast]
  );

  // Derive cart items dynamically from rawCart and current live products
  const cart: CartItem[] = useMemo(() => {
    return rawCart.flatMap((item) => {
      const product = products.find((p) => p.id === item.productId);
      if (!product) return [];
      return [{ product, quantity: item.quantity, size: item.size }];
    });
  }, [rawCart, products]);

  // Persist cart locally for shopper convenience
  useEffect(() => {
    try {
      localStorage.setItem('classy_tailors_cart_v2', JSON.stringify(rawCart));
    } catch (e) {
      console.error(e);
    }
  }, [rawCart]);

  // Admin Action: Update Base Price
  const updateBasePrice = useCallback(
    async (id: string, newPrice: number) => {
      const validPrice = Math.max(0, Math.round(newPrice));
      const { error } = await supabase
        .from('products')
        .update({ base_price: validPrice })
        .eq('id', id);

      if (error) {
        showToast(`Failed to update price: ${error.message}`, 'info');
        return;
      }

      const prod = products.find((p) => p.id === id);
      const prodName = prod ? prod.name : id;
      addLog(`Updated base price of "${prodName}" to ₹${validPrice.toLocaleString('en-IN')}`, 'price');
      showToast(`Updated price for "${prodName}" to ₹${validPrice.toLocaleString('en-IN')}`, 'info');
    },
    [products, addLog, showToast]
  );

  // Admin Action: Update Discount
  const updateDiscount = useCallback(
    async (id: string, discountPercentage: number) => {
      const clampedDiscount = Math.min(100, Math.max(0, Math.round(discountPercentage)));
      const { error } = await supabase
        .from('products')
        .update({ discount_percentage: clampedDiscount })
        .eq('id', id);

      if (error) {
        showToast(`Failed to update discount: ${error.message}`, 'info');
        return;
      }

      const prod = products.find((p) => p.id === id);
      const prodName = prod ? prod.name : id;
      if (clampedDiscount > 0) {
        addLog(`Applied ${clampedDiscount}% discount to "${prodName}"`, 'discount');
        showToast(`Applied ${clampedDiscount}% discount to "${prodName}"`, 'sale');
      } else {
        addLog(`Removed discount from "${prodName}"`, 'discount');
        showToast(`Removed discount from "${prodName}"`, 'info');
      }
    },
    [products, addLog, showToast]
  );

  // Admin Action: Storewide Discount
  const applyStorewideDiscount = useCallback(
    async (discountPercentage: number) => {
      const clampedDiscount = Math.min(100, Math.max(0, Math.round(discountPercentage)));
      const { error } = await supabase
        .from('products')
        .update({ discount_percentage: clampedDiscount })
        .neq('id', '00000000-0000-0000-0000-000000000000');

      if (error) {
        showToast(`Failed to apply storewide discount: ${error.message}`, 'info');
        return;
      }

      setActiveSaleNotice(`${clampedDiscount}% Storewide Boutique Sale Active`);
      addLog(`Applied Storewide ${clampedDiscount}% Off Sale across entire boutique`, 'storewide');
      showToast(`Storewide ${clampedDiscount}% Off Sale applied live!`, 'sale');
    },
    [addLog, showToast]
  );

  // Admin Action: Reset All Discounts
  const resetAllDiscounts = useCallback(async () => {
    const { error } = await supabase
      .from('products')
      .update({ discount_percentage: 0 })
      .neq('id', '00000000-0000-0000-0000-000000000000');

    if (error) {
      showToast(`Failed to reset discounts: ${error.message}`, 'info');
      return;
    }

    setActiveSaleNotice(null);
    addLog('Reset all product discounts to 0%', 'storewide');
    showToast('All product discounts cleared to standard pricing.', 'info');
  }, [addLog, showToast]);

  // Admin Action: Toggle Stock
  const toggleStock = useCallback(
    async (id: string) => {
      const prod = products.find((p) => p.id === id);
      if (!prod) return;
      const newStatus = !prod.inStock;

      const { error } = await supabase
        .from('products')
        .update({ in_stock: newStatus })
        .eq('id', id);

      if (error) {
        showToast(`Failed to update stock: ${error.message}`, 'info');
        return;
      }

      addLog(`Marked "${prod.name}" as ${newStatus ? 'In Stock' : 'Out of Stock'}`, 'stock');
      showToast(`"${prod.name}" is now ${newStatus ? 'In Stock' : 'Out of Stock'}`, 'info');
    },
    [products, addLog, showToast]
  );

  // Admin Action: Update Per-Size Stock Quantity
  const updateVariantStock = useCallback(
    async (variantId: string, stockQty: number) => {
      const validQty = Math.max(0, Math.round(stockQty));
      const { error } = await supabase
        .from('product_variants')
        .update({ stock_qty: validQty })
        .eq('id', variantId);

      if (error) {
        showToast(`Failed to update size stock: ${error.message}`, 'info');
        return;
      }
      showToast(`Updated size stock to ${validQty}`, 'info');
    },
    [showToast]
  );

  // Admin Action: Upload Image to boutique-images Storage Bucket
  const uploadProductImage = useCallback(async (file: File): Promise<string> => {
    const ext = file.name.split('.').pop() || 'jpg';
    const filePath = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from('boutique-images')
      .upload(filePath, file, { cacheControl: '3600', upsert: false });

    if (uploadError) {
      throw new Error(uploadError.message);
    }

    const { data } = supabase.storage.from('boutique-images').getPublicUrl(filePath);
    return data.publicUrl;
  }, []);

  // Admin Action: Add New Product + Size Variants
  const addProduct = useCallback(
    async (productData: NewProductInput) => {
      const { data: insertedProduct, error } = await supabase
        .from('products')
        .insert({
          name: productData.name,
          base_price: Math.max(0, Math.round(productData.basePrice)),
          discount_percentage: Math.min(100, Math.max(0, Math.round(productData.discountPercentage))),
          category: productData.category,
          image_url: productData.imageUrl,
          in_stock: productData.inStock,
        })
        .select('id')
        .single();

      if (error || !insertedProduct) {
        showToast(`Failed to add product: ${error?.message ?? 'Unknown error'}`, 'info');
        return;
      }

      const variantsToInsert = (
        productData.sizes && productData.sizes.length > 0
          ? productData.sizes
          : [
              { sizeLabel: 'S', stockQty: 5 },
              { sizeLabel: 'M', stockQty: 5 },
              { sizeLabel: 'L', stockQty: 5 },
              { sizeLabel: 'XL', stockQty: 5 },
            ]
      ).map((s) => ({
        product_id: insertedProduct.id,
        size_label: s.sizeLabel,
        stock_qty: Math.max(0, Math.round(s.stockQty)),
        price_override: s.priceOverride ?? null,
      }));

      const { error: variantError } = await supabase
        .from('product_variants')
        .insert(variantsToInsert);

      if (variantError) {
        showToast(`Product added, but sizes failed: ${variantError.message}`, 'info');
      }

      addLog(`Added new outfit: "${productData.name}" (₹${productData.basePrice.toLocaleString('en-IN')})`, 'product');
      showToast(`Added "${productData.name}" to live catalog`, 'success');
      await refreshProducts();
    },
    [addLog, showToast, refreshProducts]
  );

  // Admin Action: Delete Product
  const deleteProduct = useCallback(
    async (id: string) => {
      const prod = products.find((p) => p.id === id);
      const { error } = await supabase.from('products').delete().eq('id', id);

      if (error) {
        showToast(`Failed to delete product: ${error.message}`, 'info');
        return;
      }

      setRawCart((prev) => prev.filter((item) => item.productId !== id));
      addLog(`Removed "${prod ? prod.name : id}" from catalog`, 'product');
      showToast('Product removed from boutique catalog', 'info');
    },
    [products, addLog, showToast]
  );

  // Cart Operations + Supabase sync when signed in
  const addToCart = useCallback(
    (product: Product, size?: string) => {
      const firstAvailable = product.variants?.find((v) => v.stockQty > 0)?.sizeLabel;
      const chosenSize = size || firstAvailable || product.variants?.[0]?.sizeLabel || 'M';

      setRawCart((prev) => {
        const existingIndex = prev.findIndex(
          (item) => item.productId === product.id && item.size === chosenSize
        );
        const nextQty = existingIndex > -1 ? prev[existingIndex].quantity + 1 : 1;

        if (user) {
          supabase
            .from('customer_cart_items')
            .upsert(
              {
                user_id: user.id,
                product_id: product.id,
                size: chosenSize,
                quantity: nextQty,
                updated_at: new Date().toISOString(),
              },
              { onConflict: 'user_id,product_id,size' }
            )
            .then(() => {});
        }

        if (existingIndex > -1) {
          const updated = [...prev];
          updated[existingIndex] = { ...updated[existingIndex], quantity: nextQty };
          return updated;
        }
        return [...prev, { productId: product.id, quantity: 1, size: chosenSize }];
      });

      showToast(`Added "${product.name}" (${chosenSize}) to bag`, 'success');
    },
    [user, showToast]
  );

  const removeFromCart = useCallback(
    (productId: string, size: string) => {
      setRawCart((prev) =>
        prev.filter((item) => !(item.productId === productId && item.size === size))
      );

      if (user) {
        supabase
          .from('customer_cart_items')
          .delete()
          .eq('user_id', user.id)
          .eq('product_id', productId)
          .eq('size', size)
          .then(() => {});
      }
    },
    [user]
  );

  const updateCartQuantity = useCallback(
    (productId: string, size: string, quantity: number) => {
      if (quantity <= 0) {
        removeFromCart(productId, size);
        return;
      }

      setRawCart((prev) =>
        prev.map((item) =>
          item.productId === productId && item.size === size ? { ...item, quantity } : item
        )
      );

      if (user) {
        supabase
          .from('customer_cart_items')
          .upsert(
            {
              user_id: user.id,
              product_id: productId,
              size,
              quantity,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id,product_id,size' }
          )
          .then(() => {});
      }
    },
    [removeFromCart, user]
  );

  const clearCart = useCallback(() => {
    setRawCart([]);
    if (user) {
      supabase
        .from('customer_cart_items')
        .delete()
        .eq('user_id', user.id)
        .then(() => {});
    }
  }, [user]);

  // Calculated totals (using variant priceOverride if present)
  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);

  const cartTotal = cart.reduce((total, item) => {
    const variant = item.product.variants?.find((v) => v.sizeLabel === item.size);
    const unitBase = variant?.priceOverride ?? item.product.basePrice;
    const discountedPrice = calculateDiscountedPrice(unitBase, item.product.discountPercentage);
    return total + discountedPrice * item.quantity;
  }, 0);

  const cartOriginalTotal = cart.reduce((total, item) => {
    const variant = item.product.variants?.find((v) => v.sizeLabel === item.size);
    const unitBase = variant?.priceOverride ?? item.product.basePrice;
    return total + unitBase * item.quantity;
  }, 0);

  const cartSavings = Math.max(0, cartOriginalTotal - cartTotal);

  const activeDiscountCount = products.filter((p) => p.discountPercentage > 0).length;

  return (
    <BoutiqueContext.Provider
      value={{
        products,
        isLoadingProducts,
        cart,
        isCartOpen,
        activityLogs,
        viewMode,
        mobileView,
        lastUpdatedProductId,
        activeSaleNotice,
        toasts,
        user,
        isAuthLoading,
        wishlist,
        toggleWishlist,
        signInWithGoogle,
        signInOwner,
        signOutOwner,
        cartCount,
        cartTotal,
        cartOriginalTotal,
        cartSavings,
        activeDiscountCount,
        updateBasePrice,
        updateDiscount,
        applyStorewideDiscount,
        resetAllDiscounts,
        toggleStock,
        updateVariantStock,
        uploadProductImage,
        addProduct,
        deleteProduct,
        refreshProducts,
        addToCart,
        removeFromCart,
        updateCartQuantity,
        clearCart,
        setIsCartOpen,
        setViewMode,
        setMobileView,
        showToast,
        dismissToast,
      }}
    >
      {children}
    </BoutiqueContext.Provider>
  );
};