import { useState } from 'react';
import type { FormEvent } from 'react';
import { useBoutique } from '../context';
import { calculateDiscountedPrice } from '../utils/pricing';
import {
  X,
  Trash2,
  Plus,
  Minus,
  ShoppingBag,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Smartphone,
  MessageCircle,
} from 'lucide-react';
import confetti from 'canvas-confetti';

interface RazorpaySuccessResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill: {
    name: string;
    contact: string;
  };
  theme: {
    color: string;
  };
  handler: (response: RazorpaySuccessResponse) => void;
  modal?: {
    ondismiss?: () => void;
  };
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => { open: () => void };
  }
}

const PAYMENT_API_URL = (import.meta.env.VITE_PAYMENT_API_URL as string) || 'http://localhost:4000';
const BOUTIQUE_WHATSAPP_NUMBER = '919794931578';

export const CartDrawer = () => {
  const {
    cart,
    isCartOpen,
    setIsCartOpen,
    removeFromCart,
    updateCartQuantity,
    clearCart,
    cartTotal,
    cartOriginalTotal,
    cartSavings,
    showToast,
  } = useBoutique();

  const [step, setStep] = useState<'bag' | 'details' | 'confirmed'>('bag');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const [confirmedOrder, setConfirmedOrder] = useState<{
    orderId: string;
    paymentId: string;
    totalPaid: number;
    isDemo: boolean;
  } | null>(null);

  if (!isCartOpen) return null;

  const triggerSuccessConfetti = () => {
    try {
      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#cca552', '#1c1917', '#e7d4a7'],
      });
    } catch {
      // ignore
    }
  };

  const verifyOrderOnServer = async (payload: {
    razorpay_order_id: string;
    razorpay_payment_id?: string;
    razorpay_signature?: string;
    isDemo: boolean;
    fallbackTotal: number;
  }) => {
    const verifyRes = await fetch(`${PAYMENT_API_URL}/api/verify-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        razorpay_order_id: payload.razorpay_order_id,
        razorpay_payment_id: payload.razorpay_payment_id,
        razorpay_signature: payload.razorpay_signature,
      }),
    });

    const verifyData = await verifyRes.json();
    if (!verifyRes.ok || !verifyData.verified) {
      throw new Error(verifyData.error || 'Payment verification failed');
    }

    setConfirmedOrder({
      orderId: verifyData.order.id,
      paymentId: verifyData.order.razorpay_payment_id || 'UPI_VERIFIED',
      totalPaid: Number(verifyData.order.total_amount ?? payload.fallbackTotal),
      isDemo: payload.isDemo,
    });
    clearCart();
    setStep('confirmed');
    triggerSuccessConfetti();
    showToast('UPI payment confirmed! Order placed.', 'success');
  };

  const handlePayWithUpi = async (e: FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);

    if (!customerName.trim() || customerPhone.trim().length < 10 || !shippingAddress.trim()) {
      setCheckoutError('Please enter your full name, valid 10-digit phone number, and delivery address.');
      return;
    }

    setIsProcessing(true);
    try {
      const createRes = await fetch(`${PAYMENT_API_URL}/api/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          shippingAddress: shippingAddress.trim(),
          items: cart.map((item) => ({
            productId: item.product.id,
            size: item.size,
            quantity: item.quantity,
          })),
        }),
      });

      const orderData = await createRes.json();
      if (!createRes.ok) {
        throw new Error(orderData.error || 'Unable to start UPI payment');
      }

      if (orderData.demoMode || !window.Razorpay) {
        await verifyOrderOnServer({
          razorpay_order_id: orderData.razorpayOrderId,
          isDemo: true,
          fallbackTotal: orderData.totalAmount,
        });
        setIsProcessing(false);
        return;
      }

      const rzp = new window.Razorpay({
        key: orderData.keyId,
        amount: orderData.amountPaise,
        currency: orderData.currency || 'INR',
        name: 'Classy Fashion Boutique',
        description: `Order (${cart.length} ${cart.length === 1 ? 'item' : 'items'})`,
        order_id: orderData.razorpayOrderId,
        prefill: {
          name: customerName.trim(),
          contact: customerPhone.trim(),
        },
        theme: {
          color: '#1c1917',
        },
        handler: async (response) => {
          try {
            await verifyOrderOnServer({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              isDemo: false,
              fallbackTotal: orderData.totalAmount,
            });
          } catch (err) {
            setCheckoutError(err instanceof Error ? err.message : 'Verification failed');
          } finally {
            setIsProcessing(false);
          }
        },
        modal: {
          ondismiss: () => {
            setIsProcessing(false);
            showToast('UPI checkout closed before payment completed', 'info');
          },
        },
      });

      rzp.open();
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Checkout failed');
      setIsProcessing(false);
    }
  };

  const handleFinishOrder = () => {
    setConfirmedOrder(null);
    setStep('bag');
    setIsCartOpen(false);
  };

  const whatsappTrackingUrl = confirmedOrder
    ? `https://wa.me/${BOUTIQUE_WHATSAPP_NUMBER}?text=${encodeURIComponent(
        [
          'Hello Classy Fashion Boutique, I would like a status/tracking update on my order:',
          `• Order ID: ${confirmedOrder.orderId.slice(0, 8).toUpperCase()}`,
          `• Payment Ref: ${confirmedOrder.paymentId}`,
          `• Amount Paid: ₹${confirmedOrder.totalPaid.toLocaleString('en-IN')}`,
          `• Name: ${customerName.trim()}`,
          `• Phone: ${customerPhone.trim()}`,
          `• Address: ${shippingAddress.trim()}`,
        ].join('\n')
      )}`
    : `https://wa.me/${BOUTIQUE_WHATSAPP_NUMBER}`;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      <div
        onClick={() => setIsCartOpen(false)}
        className="absolute inset-0 bg-stone-900/60 backdrop-blur-xs transition-opacity duration-300"
      />

      <div className="absolute inset-y-0 right-0 max-w-full flex pl-6 sm:pl-10">
        <div className="w-screen max-w-md bg-white shadow-2xl flex flex-col justify-between">
          {/* Header */}
          <div className="p-5 border-b border-stone-200 flex items-center justify-between bg-stone-50/50">
            <div className="flex items-center gap-2">
              {step === 'details' && (
                <button
                  type="button"
                  onClick={() => {
                    setStep('bag');
                    setCheckoutError(null);
                  }}
                  className="p-1 rounded text-stone-500 hover:text-stone-900"
                  aria-label="Back to bag"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              <ShoppingBag className="w-4 h-4 text-stone-800" />
              <h2 className="font-serif text-lg font-medium text-stone-900 tracking-wide">
                {step === 'details' ? 'Delivery & UPI Payment' : 'Boutique Shopping Bag'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setIsCartOpen(false)}
              className="p-1.5 rounded-full text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors"
              aria-label="Close cart"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body Content */}
          <div className="flex-1 overflow-y-auto p-5">
            {step === 'confirmed' && confirmedOrder ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-4">
                <div className="w-14 h-14 rounded-full bg-stone-900 text-amber-300 flex items-center justify-center shadow-lg">
                  <Sparkles className="w-7 h-7" />
                </div>
                <h3 className="font-serif text-2xl text-stone-900">Order Confirmed</h3>
                <p className="text-xs text-stone-600 leading-relaxed max-w-xs">
                  Thank you, <span className="font-semibold text-stone-900">{customerName}</span>! Your UPI payment is verified and our boutique team is preparing your order.
                </p>
                <div className="bg-stone-50 p-4 border border-stone-200 text-left w-full text-xs text-stone-700 space-y-1.5 rounded">
                  <div className="flex justify-between font-semibold">
                    <span>Order ID:</span>
                    <span className="font-mono">{confirmedOrder.orderId.slice(0, 8).toUpperCase()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Payment Ref:</span>
                    <span className="font-mono text-[11px]">{confirmedOrder.paymentId}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Total Paid:</span>
                    <span className="font-semibold text-emerald-700">
                      ₹{confirmedOrder.totalPaid.toLocaleString('en-IN')}
                    </span>
                  </div>
                  {confirmedOrder.isDemo && (
                    <div className="pt-1 text-[10px] text-amber-700">
                      Recorded in Demo UPI Mode (add Razorpay keys in backend/.env for live UPI popup).
                    </div>
                  )}
                </div>

                <a
                  href={whatsappTrackingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3 bg-emerald-700 hover:bg-emerald-600 text-white text-xs uppercase tracking-widest font-semibold transition-colors flex items-center justify-center gap-2 rounded"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Track Order on WhatsApp</span>
                </a>

                <button
                  type="button"
                  onClick={handleFinishOrder}
                  className="w-full py-3 bg-stone-900 text-white text-xs uppercase tracking-widest font-medium hover:bg-stone-800 transition-colors"
                >
                  Continue Shopping
                </button>
              </div>
            ) : cart.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-3">
                <ShoppingBag className="w-12 h-12 text-stone-300 stroke-[1.5]" />
                <h3 className="font-serif text-lg text-stone-700">Your shopping bag is empty</h3>
                <p className="text-xs text-stone-600 max-w-xs leading-relaxed">
                  Explore our handcrafted ethnic wear, tailored co-ords, and festive pieces.
                </p>
                <button
                  type="button"
                  onClick={() => setIsCartOpen(false)}
                  className="mt-2 px-5 py-2.5 border border-stone-300 text-stone-800 hover:border-stone-900 text-xs uppercase tracking-widest transition-colors font-medium"
                >
                  Continue Browsing
                </button>
              </div>
            ) : step === 'details' ? (
              <form id="upi-checkout-form" onSubmit={handlePayWithUpi} className="space-y-4 text-xs">
                <div className="p-3 bg-amber-50/70 border border-amber-200 rounded text-amber-900 flex items-center gap-2">
                  <Smartphone className="w-4 h-4 shrink-0 text-amber-700" />
                  <span>Pay instantly via GPay, PhonePe, Paytm, BHIM, or any UPI app.</span>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-700 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Ananya Sharma"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full px-3 py-2.5 border border-stone-300 rounded text-stone-900 focus:outline-none focus:border-stone-900"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-700 mb-1">
                    Mobile Number (WhatsApp / Delivery Updates) *
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="10-digit mobile number"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full px-3 py-2.5 border border-stone-300 rounded text-stone-900 focus:outline-none focus:border-stone-900 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-700 mb-1">
                    Complete Delivery Address & Pincode *
                  </label>
                  <textarea
                    rows={3}
                    required
                    placeholder="House/Flat No., Street, Area, City, State - Pincode"
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded text-stone-900 focus:outline-none focus:border-stone-900"
                  />
                </div>

                {checkoutError && (
                  <p className="text-[11px] text-rose-600 bg-rose-50 border border-rose-200 rounded px-3 py-2">
                    {checkoutError}
                  </p>
                )}
              </form>
            ) : (
              <div className="space-y-4">
                {cart.map((item) => {
                  const variant = item.product.variants?.find((v) => v.sizeLabel === item.size);
                  const unitBase = variant?.priceOverride ?? item.product.basePrice;
                  const hasDiscount = item.product.discountPercentage > 0;
                  const unitPrice = calculateDiscountedPrice(
                    unitBase,
                    item.product.discountPercentage
                  );

                  return (
                    <div
                      key={`${item.product.id}-${item.size}`}
                      className="flex gap-4 p-3.5 border border-stone-200/80 bg-white hover:border-stone-300 transition-colors"
                    >
                      <div className="w-20 h-24 bg-stone-100 shrink-0 overflow-hidden">
                        <img
                          src={item.product.imageUrl}
                          alt={item.product.name}
                          className="w-full h-full object-cover object-top"
                        />
                      </div>

                      <div className="flex-1 flex flex-col justify-between">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="font-serif text-sm font-medium text-stone-900 line-clamp-1">
                              {item.product.name}
                            </h4>
                            <button
                              type="button"
                              onClick={() => removeFromCart(item.product.id, item.size)}
                              className="text-stone-400 hover:text-rose-600 transition-colors p-1"
                              aria-label="Remove item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <p className="text-[11px] text-stone-500 mt-0.5">
                            Size: <span className="font-medium text-stone-700">{item.size}</span>
                          </p>

                          <div className="flex items-baseline gap-1.5 mt-1">
                            <span className="text-xs font-semibold text-stone-900">
                              ₹{unitPrice.toLocaleString('en-IN')}
                            </span>
                            {hasDiscount && (
                              <span className="text-[10px] text-stone-400 line-through">
                                ₹{unitBase.toLocaleString('en-IN')}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-stone-100 mt-2">
                          <div className="inline-flex items-center border border-stone-200 rounded">
                            <button
                              type="button"
                              onClick={() =>
                                updateCartQuantity(item.product.id, item.size, item.quantity - 1)
                              }
                              className="p-1 text-stone-500 hover:text-stone-900 hover:bg-stone-50 transition-colors"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="px-2.5 text-xs font-medium text-stone-800">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateCartQuantity(item.product.id, item.size, item.quantity + 1)
                              }
                              className="p-1 text-stone-500 hover:text-stone-900 hover:bg-stone-50 transition-colors"
                              aria-label="Increase quantity"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>

                          <span className="text-xs font-medium text-stone-900">
                            ₹{(unitPrice * item.quantity).toLocaleString('en-IN')}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer Totals & Checkout */}
          {step !== 'confirmed' && cart.length > 0 && (
            <div className="p-5 border-t border-stone-200 bg-stone-50 space-y-3">
              <div className="space-y-1.5 text-xs text-stone-600">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>₹{cartOriginalTotal.toLocaleString('en-IN')}</span>
                </div>

                {cartSavings > 0 && (
                  <div className="flex justify-between text-amber-800 font-medium">
                    <span className="flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-amber-600" />
                      Boutique Discount Savings
                    </span>
                    <span>-₹{cartSavings.toLocaleString('en-IN')}</span>
                  </div>
                )}

                <div className="flex justify-between">
                  <span>Delivery</span>
                  <span className="text-emerald-700 font-medium uppercase tracking-wider text-[11px]">
                    Free Express Shipping
                  </span>
                </div>

                <div className="pt-2 border-t border-stone-200 flex justify-between text-sm font-semibold text-stone-900">
                  <span>Total Payable</span>
                  <span className="font-serif text-base">
                    ₹{cartTotal.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {step === 'bag' ? (
                <button
                  type="button"
                  onClick={() => setStep('details')}
                  className="w-full min-h-[46px] bg-stone-900 text-white hover:bg-stone-800 active:scale-[0.99] text-xs uppercase tracking-widest font-medium transition-all flex items-center justify-center gap-2 shadow-md"
                >
                  <span>Proceed to Delivery & UPI</span>
                  <ArrowRight className="w-3.5 h-3.5 text-stone-300" />
                </button>
              ) : (
                <button
                  type="submit"
                  form="upi-checkout-form"
                  disabled={isProcessing}
                  className="w-full min-h-[46px] bg-emerald-700 text-white hover:bg-emerald-600 disabled:opacity-50 active:scale-[0.99] text-xs uppercase tracking-widest font-semibold transition-all flex items-center justify-center gap-2 shadow-md"
                >
                  <Smartphone className="w-4 h-4" />
                  <span>
                    {isProcessing
                      ? 'Initiating UPI Payment...'
                      : `Pay ₹${cartTotal.toLocaleString('en-IN')} via UPI`}
                  </span>
                </button>
              )}

              <div className="flex items-center justify-center gap-1.5 text-[10px] text-stone-600 uppercase tracking-widest pt-1">
                <ShieldCheck className="w-3.5 h-3.5 text-stone-500" />
                <span>256-Bit Encrypted UPI Checkout</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};