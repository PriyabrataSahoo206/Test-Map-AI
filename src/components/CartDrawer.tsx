import React, { useState } from 'react';
import { CheckCircle2, Loader2, MapPin, Minus, Plus, ShoppingBag, Tag, X } from 'lucide-react';
import type { CartItem, SwiggyDish, SwiggyOrder, SwiggyUser } from '../shared/swiggyTypes';
import { SwiggyAttributionBadge } from './SwiggyAttributionBadge';

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  items: CartItem[];
  user: SwiggyUser | null;
  selectedArea: string;
  selectedAddressLabel: string;
  onUpdateQty: (dish: SwiggyDish, nextQty: number) => void;
  onRequireAuth: () => void;
  onPlaceOrder: (payload: {
    deliveryArea: string;
    deliveryAddress: string;
    couponCode: string | null;
  }) => Promise<SwiggyOrder>;
  onViewOrders: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  open,
  onClose,
  items,
  user,
  selectedArea,
  selectedAddressLabel,
  onUpdateQty,
  onRequireAuth,
  onPlaceOrder,
  onViewOrders,
}) => {
  const [coupon, setCoupon] = useState('SWIGGY20');
  const [applyCoupon, setApplyCoupon] = useState(true);
  const [address, setAddress] = useState('');
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placedOrder, setPlacedOrder] = useState<SwiggyOrder | null>(null);

  if (!open) return null;

  const subtotal = items.reduce((sum, i) => sum + i.lineTotal, 0);
  const deliveryFee = subtotal === 0 ? 0 : subtotal >= 299 ? 0 : 29;
  const taxes = Math.round(subtotal * 0.05);
  const code = applyCoupon ? coupon.trim().toUpperCase() : '';
  const discount =
    code === 'SWIGGY20' && subtotal >= 149
      ? Math.min(60, Math.round(subtotal * 0.2))
      : code === 'WELCOME50' && subtotal >= 199
        ? 50
        : 0;
  const total = Math.max(0, subtotal + deliveryFee + taxes - discount);

  const handleCheckout = async () => {
    if (!user) {
      onClose();
      onRequireAuth();
      return;
    }
    const finalAddress = address.trim() || selectedAddressLabel || `${selectedArea} Main Road`;
    setError(null);
    setPlacing(true);
    try {
      const order = await onPlaceOrder({
        deliveryArea: selectedArea === 'All Areas' ? items[0]?.dish.area || 'Koramangala' : selectedArea,
        deliveryAddress: finalAddress,
        couponCode: discount > 0 ? code : null,
      });
      setPlacedOrder(order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order could not be placed.');
    } finally {
      setPlacing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-[#02060C]/45 backdrop-blur-[1px]"
        onClick={() => {
          setPlacedOrder(null);
          onClose();
        }}
      />
      <aside className="relative z-10 w-full max-w-[440px] bg-[#F5F5F7] h-full shadow-2xl flex flex-col">
        <div className="bg-white px-6 py-5 border-b border-[#E9E9EB] flex items-center justify-between">
          <div>
            <h2 className="font-display text-xl font-extrabold text-[#02060C]">
              {placedOrder ? 'Order Confirmed' : 'Your Cart'}
            </h2>
            {!placedOrder && (
              <p className="text-xs text-[#686B78] mt-0.5 tabular-nums">
                {items.reduce((s, i) => s + i.quantity, 0)} item(s)
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setPlacedOrder(null);
              onClose();
            }}
            aria-label="Close cart"
            className="w-9 h-9 rounded-full hover:bg-[#F2F2F3] flex items-center justify-center text-[#02060C]/75 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#102D2B]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {placedOrder ? (
            <div className="bg-white rounded-2xl border border-[#E9E9EB] p-6 text-center space-y-5">
              {/* Stage 04 Track — Mandatory Swiggy Builders Club attribution badge on confirmation screen */}
              <div className="flex justify-center">
                <SwiggyAttributionBadge size="standard" tone="salt" />
              </div>

              <div className="w-14 h-14 rounded-full bg-[#E8F7F1] text-[#1BA672] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-xl font-extrabold text-[#02060C]">
                  Order #{placedOrder.id} confirmed
                </h3>
                <p className="text-sm text-[#686B78]">
                  Preparing for {placedOrder.deliveryAddress} ({placedOrder.deliveryArea}).
                </p>
              </div>
              <div className="bg-[#FDF5EE] rounded-xl p-4 text-sm font-bold text-[#02060C] tabular-nums">
                Total Paid: ₹{placedOrder.total}
              </div>
              <button
                type="button"
                onClick={() => {
                  setPlacedOrder(null);
                  onClose();
                  onViewOrders();
                }}
                className="w-full h-11 rounded-xl bg-[#102D2B] hover:bg-[#194440] text-white font-bold text-sm cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102D2B]"
              >
                Track Live Order Status
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E9E9EB] p-10 text-center space-y-4">
              <ShoppingBag className="w-12 h-12 text-[#FF5200]/60 mx-auto" />
              <h3 className="font-display text-lg font-extrabold text-[#02060C]">
                Your cart is empty
              </h3>
              <p className="text-sm text-[#686B78]">
                Add dishes from TasteMap AI discovery to order through Swiggy.
              </p>
              <div className="flex justify-center pt-1">
                <SwiggyAttributionBadge size="compact" tone="light" />
              </div>
            </div>
          ) : (
            <>
              {/* Stage 03 Order — Mandatory badge kept strictly separate from Place Order CTA */}
              <div className="bg-white rounded-2xl border border-[#E9E9EB] px-3 py-1.5 flex items-center justify-between flex-wrap gap-2">
                <SwiggyAttributionBadge size="standard" tone="light" />
              </div>

              <div className="bg-white rounded-2xl border border-[#E9E9EB] divide-y divide-[#F0F0F2] overflow-hidden">
                {items.map((item) => (
                  <div key={item.dishId} className="p-4 flex items-center gap-3">
                    <img
                      src={item.dish.imageUrl}
                      alt={item.dish.name}
                      className="w-14 h-14 rounded-xl object-cover shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-[13px] font-bold text-[#02060C] line-clamp-1">
                        {item.dish.name}
                      </div>
                      <div className="text-[12px] text-[#686B78] truncate">
                        {item.dish.restaurant}
                      </div>
                      <div className="text-[13px] font-bold text-[#02060C] mt-1 tabular-nums">
                        ₹{item.lineTotal}
                      </div>
                    </div>
                    <div className="h-8 rounded-lg border border-[#1BA672] flex items-center shrink-0">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.dish, item.quantity - 1)}
                        className="w-7 h-full flex items-center justify-center text-[#1BA672] cursor-pointer"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-6 text-center text-xs font-extrabold text-[#1BA672] tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.dish, item.quantity + 1)}
                        className="w-7 h-full flex items-center justify-center text-[#1BA672] cursor-pointer"
                        aria-label="Increase quantity"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="bg-white rounded-2xl border border-[#E9E9EB] p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#02060C]">
                    <Tag className="w-4 h-4 text-[#FF5200]" />
                    Promo Code
                  </div>
                  <button
                    type="button"
                    onClick={() => setApplyCoupon((v) => !v)}
                    className="text-xs font-bold text-[#FF5200] cursor-pointer"
                  >
                    {applyCoupon ? 'Remove' : 'Apply'}
                  </button>
                </div>
                <input
                  type="text"
                  value={coupon}
                  onChange={(e) => setCoupon(e.target.value.toUpperCase())}
                  placeholder="SWIGGY20 or WELCOME50"
                  className="w-full h-9 px-3 rounded-lg border border-[#E9E9EB] text-xs font-bold tracking-wider focus:outline-none focus:border-[#FF5200]"
                />
                {discount > 0 && (
                  <div className="text-xs font-semibold text-[#1BA672]">
                    Saved ₹{discount} with {code}!
                  </div>
                )}
              </div>

              <div className="bg-white rounded-2xl border border-[#E9E9EB] p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-bold text-[#02060C]">
                  <MapPin className="w-4 h-4 text-[#FF5200]" />
                  Delivery Address
                </div>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder={selectedAddressLabel || 'Enter hostel, flat, or street landmark'}
                  className="w-full h-10 px-3 rounded-lg border border-[#E9E9EB] text-sm focus:outline-none focus:border-[#FF5200]"
                />
              </div>

              <div className="bg-white rounded-2xl border border-[#E9E9EB] p-4 space-y-2 text-[13px]">
                <div className="font-bold text-[#02060C] mb-1">Bill Details</div>
                <div className="flex justify-between text-[#686B78]">
                  <span>Item Total</span>
                  <span className="tabular-nums">₹{subtotal}</span>
                </div>
                <div className="flex justify-between text-[#686B78]">
                  <span>Delivery Fee</span>
                  <span className="tabular-nums">{deliveryFee === 0 ? 'FREE' : `₹${deliveryFee}`}</span>
                </div>
                <div className="flex justify-between text-[#686B78]">
                  <span>GST &amp; Charges (5%)</span>
                  <span className="tabular-nums">₹{taxes}</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-[#1BA672] font-semibold">
                    <span>Promo Discount ({code})</span>
                    <span className="tabular-nums">-₹{discount}</span>
                  </div>
                )}
                <div className="pt-2 border-t border-[#E9E9EB] flex justify-between font-extrabold text-[15px] text-[#02060C]">
                  <span>TO PAY</span>
                  <span className="tabular-nums">₹{total}</span>
                </div>
              </div>

              {error && (
                <div className="rounded-xl bg-[#FDF2F1] border border-[#F5C6C2] p-3 text-xs text-[#B9382C]">
                  {error}
                </div>
              )}
            </>
          )}
        </div>

        {/* Place Order CTA kept strictly separate from the Swiggy attribution badge */}
        {!placedOrder && items.length > 0 && (
          <div className="bg-white p-5 border-t border-[#E9E9EB]">
            <button
              type="button"
              disabled={placing}
              onClick={handleCheckout}
              className="w-full h-12 rounded-xl bg-[#FF5200] hover:bg-[#FC8019] text-white font-display text-[15px] font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF5200]"
            >
              {placing && <Loader2 className="w-4 h-4 animate-spin" />}
              {user ? `Place Order · ₹${total}` : 'Sign In to Place Order'}
            </button>
          </div>
        )}
      </aside>
    </div>
  );
};
