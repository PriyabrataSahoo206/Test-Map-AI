import React from 'react';
import { CheckCircle2, Clock, Package, X } from 'lucide-react';
import type { SwiggyOrder } from '../shared/swiggyTypes';
import { SwiggyAttributionBadge } from './SwiggyAttributionBadge';

interface OrderTrackerProps {
  open: boolean;
  onClose: () => void;
  orders: SwiggyOrder[];
  loading: boolean;
}

const DELIVERY_STEPS = ['Confirmed', 'Preparing', 'Out for Delivery', 'Delivered'] as const;

export const OrderTracker: React.FC<OrderTrackerProps> = ({
  open,
  onClose,
  orders,
  loading,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-[#02060C]/45 backdrop-blur-[1px]" onClick={onClose} />
      <aside
        className="relative z-10 w-full max-w-[480px] bg-[#F5F5F7] h-full shadow-2xl flex flex-col"
        aria-label="Order tracker and history"
      >
        <div className="bg-white px-6 py-5 border-b border-[#E9E9EB] flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-extrabold text-[#02060C]">
              Orders &amp; Live Tracker
            </h2>
            <p className="text-xs text-[#686B78] mt-0.5 tabular-nums">{orders.length} order(s)</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close order tracker"
            className="w-9 h-9 rounded-full hover:bg-[#F2F2F3] flex items-center justify-center text-[#02060C]/75 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#102D2B]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Stage 04 Track — Mandatory Swiggy Builders Club attribution badge */}
        <div className="bg-white px-4 py-1.5 border-b border-[#E9E9EB]">
          <SwiggyAttributionBadge size="standard" tone="light" />
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {loading ? (
            <div className="bg-white rounded-2xl p-8 text-center text-sm text-[#686B78]">
              Loading your orders…
            </div>
          ) : orders.length === 0 ? (
            <div className="bg-white rounded-2xl p-10 text-center space-y-3 border border-[#E9E9EB]">
              <Package className="w-11 h-11 text-[#FF5200]/60 mx-auto" />
              <h3 className="font-display text-lg font-bold text-[#02060C]">No orders yet</h3>
              <p className="text-sm text-[#686B78]">
                Orders placed in TasteMap AI persist here with live status tracking.
              </p>
            </div>
          ) : (
            orders.map((order) => {
              const currentStepIdx = Math.max(
                0,
                DELIVERY_STEPS.findIndex((s) => s.toLowerCase() === order.status.toLowerCase())
              );
              return (
                <article
                  key={order.id}
                  className="bg-white rounded-2xl border border-[#E9E9EB] p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#F0F0F2]">
                    <div>
                      <div className="font-display text-sm font-extrabold text-[#02060C]">
                        Order #{order.id}
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-[#686B78] mt-0.5">
                        <Clock className="w-3.5 h-3.5" />
                        {new Date(order.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#E8F7F1] text-[#1BA672] text-[11px] font-bold">
                      {order.status}
                    </span>
                  </div>

                  {/* Live delivery status tracker steps */}
                  <div className="grid grid-cols-4 gap-2 pt-1">
                    {DELIVERY_STEPS.map((step, idx) => {
                      const done = idx <= currentStepIdx;
                      return (
                        <div key={step} className="space-y-1.5">
                          <div
                            className={`h-1.5 rounded-full ${
                              done ? 'bg-[#1BA672]' : 'bg-[#E9E9EB]'
                            }`}
                          />
                          <div
                            className={`text-[11px] leading-tight flex items-center gap-1 ${
                              done ? 'font-bold text-[#02060C]' : 'text-[#686B78]'
                            }`}
                          >
                            {done && <CheckCircle2 className="w-3 h-3 text-[#1BA672] shrink-0" />}
                            <span className="truncate">{step}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <ul className="space-y-1.5 text-[13px] text-[#02060C]/85">
                    {order.items.map((item, idx) => (
                      <li key={`${order.id}-${idx}`} className="flex justify-between gap-2">
                        <span className="truncate">
                          {item.quantity} × {item.name}
                        </span>
                        <span className="tabular-nums font-medium shrink-0">
                          ₹{item.price * item.quantity}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <div className="pt-2.5 border-t border-[#F0F0F2] flex items-center justify-between text-xs text-[#686B78]">
                    <span className="truncate max-w-[65%]">{order.deliveryAddress}</span>
                    <span className="font-display text-sm font-extrabold text-[#02060C] tabular-nums">
                      Total ₹{order.total}
                    </span>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
};
