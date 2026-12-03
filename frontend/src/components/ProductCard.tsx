import { useState, useEffect, useMemo } from 'react';
import { Check, ShoppingBag, Sparkles, Heart } from 'lucide-react';
import type { Product } from '../types';
import { useBoutique } from '../context';
import { calculateDiscountedPrice } from '../utils/pricing';

const FALLBACK_SIZES = ['S', 'M', 'L', 'XL'];

export const ProductCard = ({ product }: { product: Product }) => {
  const { addToCart, lastUpdatedProductId, wishlist, toggleWishlist } = useBoutique();

  const sizeOptions = useMemo(() => {
    if (product.variants && product.variants.length > 0) {
      return product.variants.map((v) => ({
        label: v.sizeLabel,
        stockQty: v.stockQty,
        priceOverride: v.priceOverride,
      }));
    }
    return FALLBACK_SIZES.map((label) => ({
      label,
      stockQty: product.inStock ? 5 : 0,
      priceOverride: null,
    }));
  }, [product.variants, product.inStock]);

  const firstAvailableSize =
    sizeOptions.find((s) => s.stockQty > 0)?.label ?? sizeOptions[0]?.label ?? 'M';

  const [selectedSize, setSelectedSize] = useState<string>(firstAvailableSize);
  const [isAdding, setIsAdding] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);

  useEffect(() => {
    const currentVariant = sizeOptions.find((s) => s.label === selectedSize);
    if (!currentVariant || currentVariant.stockQty <= 0) {
      setSelectedSize(firstAvailableSize);
    }
  }, [sizeOptions, selectedSize, firstAvailableSize]);

  const activeVariant = sizeOptions.find((s) => s.label === selectedSize);
  const effectiveBasePrice = activeVariant?.priceOverride ?? product.basePrice;
  const hasDiscount = product.discountPercentage > 0;
  const discountedPrice = calculateDiscountedPrice(effectiveBasePrice, product.discountPercentage);
  const isRecentlyUpdated = lastUpdatedProductId === product.id;
  const isWishlisted = wishlist.includes(product.id);

  const isSizeAvailable = (activeVariant?.stockQty ?? 0) > 0;
  const canPurchase = product.inStock && isSizeAvailable;

  const handleAddToCart = () => {
    if (!canPurchase) return;
    setIsAdding(true);
    addToCart(product, selectedSize);
    setTimeout(() => setIsAdding(false), 700);
  };

  return (
    <div
      className={`group relative flex flex-col bg-white border transition-all duration-300 ${
        isRecentlyUpdated
          ? 'border-amber-400 ring-2 ring-amber-400/40 shadow-lg scale-[1.01]'
          : 'border-stone-200/80 hover:border-stone-400 hover:shadow-md'
      }`}
    >
      {isRecentlyUpdated && (
        <div className="absolute top-3 left-3 z-20 bg-stone-900 text-amber-300 text-[10px] font-semibold tracking-wider uppercase px-2.5 py-1 rounded-full flex items-center gap-1 shadow-md animate-bounce">
          <Sparkles className="w-3 h-3 text-amber-400" />
          <span>Live Sync Updated</span>
        </div>
      )}

      <div className="relative aspect-[3/4] w-full overflow-hidden bg-stone-100">
        <img
          src={product.imageUrl}
          alt={product.name}
          onLoad={() => setImageLoaded(true)}
          className={`h-full w-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-105 ${
            imageLoaded ? 'opacity-100' : 'opacity-0'
          }`}
          loading="lazy"
        />

        {!imageLoaded && (
          <div className="absolute inset-0 flex items-center justify-center bg-stone-100 text-stone-400 text-xs font-serif">
            Classy Fashion
          </div>
        )}

        {/* Wishlist Heart Toggle */}
        <button
          type="button"
          onClick={() => toggleWishlist(product.id)}
          className="absolute top-3 right-3 z-20 p-2 rounded-full bg-white/90 hover:bg-white text-stone-700 shadow-sm border border-stone-200/80 transition-transform active:scale-90"
          aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
          title={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
        >
          <Heart
            className={`w-4 h-4 transition-colors ${
              isWishlisted ? 'fill-rose-600 text-rose-600' : 'text-stone-600 hover:text-rose-600'
            }`}
          />
        </button>

        {hasDiscount && !isRecentlyUpdated && (
          <div className="absolute top-3 left-3 z-10">
            <span className="inline-flex items-center px-2.5 py-1 bg-stone-900 text-amber-300 text-[11px] font-medium tracking-wider uppercase shadow">
              -{product.discountPercentage}% OFF
            </span>
          </div>
        )}

        {!product.inStock && (
          <div className="absolute inset-0 bg-stone-900/60 backdrop-blur-[2px] flex items-center justify-center z-10">
            <span className="px-4 py-2 bg-stone-900 text-stone-200 text-xs uppercase tracking-widest font-medium border border-stone-700">
              Temporarily Reserved
            </span>
          </div>
        )}
      </div>

      <div className="p-4 sm:p-5 flex flex-col flex-1 justify-between">
        <div>
          <div className="flex items-center justify-between text-[11px] uppercase tracking-widest text-stone-600 mb-1.5">
            <span>{product.category}</span>
            {hasDiscount && (
              <span className="text-amber-700 font-medium">Limited Sale</span>
            )}
          </div>

          <h3 className="font-serif text-base sm:text-lg font-medium text-stone-900 line-clamp-1 mb-2">
            {product.name}
          </h3>

          <p className="text-xs text-stone-600 line-clamp-2 leading-relaxed mb-4">
            {product.description}
          </p>
        </div>

        <div>
          <div className="flex items-baseline gap-2 mb-4 flex-wrap">
            {hasDiscount ? (
              <>
                <span className="text-lg sm:text-xl font-semibold text-stone-900">
                  ₹{discountedPrice.toLocaleString('en-IN')}
                </span>
                <span className="text-xs sm:text-sm text-stone-500 line-through">
                  ₹{effectiveBasePrice.toLocaleString('en-IN')}
                </span>
                <span className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                  Save ₹{(effectiveBasePrice - discountedPrice).toLocaleString('en-IN')}
                </span>
              </>
            ) : (
              <span className="text-lg sm:text-xl font-medium text-stone-900">
                ₹{effectiveBasePrice.toLocaleString('en-IN')}
              </span>
            )}
          </div>

          {/* Size Variant Pills */}
          <div className="mb-4">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-stone-600 mb-1.5 font-medium">
              <span>Select Size:</span>
              {activeVariant && (
                <span className={activeVariant.stockQty > 0 ? 'text-emerald-700' : 'text-rose-600'}>
                  {activeVariant.stockQty > 0 ? `${activeVariant.stockQty} left` : 'Sold out'}
                </span>
              )}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {sizeOptions.map((opt) => {
                const soldOut = opt.stockQty <= 0;
                const isSelected = selectedSize === opt.label;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    disabled={soldOut}
                    onClick={() => setSelectedSize(opt.label)}
                    className={`py-1.5 text-[10px] sm:text-[11px] font-medium tracking-wide uppercase transition-all rounded-xs border ${
                      soldOut
                        ? 'border-stone-200 bg-stone-100 text-stone-400 line-through cursor-not-allowed'
                        : isSelected
                        ? 'border-stone-900 bg-stone-900 text-white shadow-xs'
                        : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-stone-400 hover:bg-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={handleAddToCart}
            disabled={!canPurchase || isAdding}
            className={`w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 text-xs uppercase tracking-widest font-medium transition-all duration-200 ${
              !canPurchase
                ? 'bg-stone-200 text-stone-600 cursor-not-allowed border border-stone-300'
                : isAdding
                ? 'bg-stone-800 text-white'
                : 'bg-stone-900 text-white hover:bg-stone-800 active:scale-[0.99] shadow-sm'
            }`}
          >
            {isAdding ? (
              <>
                <Check className="w-4 h-4 text-emerald-300 animate-in zoom-in" />
                <span>Added to Bag</span>
              </>
            ) : !product.inStock ? (
              <span>Unavailable</span>
            ) : !isSizeAvailable ? (
              <span>Size Sold Out</span>
            ) : (
              <>
                <ShoppingBag className="w-3.5 h-3.5 text-stone-300" />
                <span>Add to Shopping Bag</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};