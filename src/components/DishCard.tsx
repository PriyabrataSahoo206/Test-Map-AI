import React from 'react';
import { Minus, Plus, Star } from 'lucide-react';
import type { SwiggyDish } from '../shared/swiggyTypes';
import { SwiggyAttributionBadge } from './SwiggyAttributionBadge';

interface DishCardProps {
  dish: SwiggyDish;
  quantity: number;
  matchScore: number;
  onUpdateQty: (dish: SwiggyDish, nextQty: number) => void;
  onSelectDish?: (dish: SwiggyDish) => void;
}

export const DishCard: React.FC<DishCardProps> = ({
  dish,
  quantity,
  matchScore,
  onUpdateQty,
  onSelectDish,
}) => {
  const vegClass =
    dish.diet === 'veg' || dish.diet === 'vegan'
      ? 'is-veg'
      : dish.diet === 'egg'
        ? 'is-egg'
        : 'is-nonveg';

  return (
    <article className="flex flex-col rounded-[16px] border border-[#E9E9EB] bg-white overflow-hidden transition-shadow duration-200 hover:shadow-[0_10px_28px_rgba(2,6,12,0.08)]">
      {/* 16px rounded food image with TasteFit score grounded strictly in Taste Passport */}
      <button
        type="button"
        onClick={() => onSelectDish?.(dish)}
        className="relative aspect-[4/3] w-full overflow-hidden bg-[#FDF5EE] text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#FF5200]"
      >
        <img
          src={dish.imageUrl}
          alt={dish.name}
          loading="lazy"
          className="w-full h-full object-cover"
        />
        <div
          className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#02060C]/85 via-[#02060C]/35 to-transparent"
          aria-hidden="true"
        />
        <div className="absolute inset-x-3 bottom-2.5 flex items-center justify-between gap-2">
          <span className="px-2.5 py-1 rounded-md bg-[#102D2B] text-white text-[12px] font-bold tabular-nums">
            {matchScore}% TasteFit
          </span>
          <span className="text-[12px] font-semibold text-white tabular-nums">
            {dish.deliveryTimeRange}
          </span>
        </div>
      </button>

      {/* Card body */}
      <div className="flex-1 flex flex-col justify-between p-4 gap-3">
        <div className="space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <span className={`veg-indicator ${vegClass} mt-1`} aria-label={dish.diet} />
              <h3
                onClick={() => onSelectDish?.(dish)}
                className="font-display text-[15px] font-semibold text-[#02060C]/92 leading-snug line-clamp-1 cursor-pointer hover:text-[#FF5200] transition-colors"
                title={dish.name}
              >
                {dish.name}
              </h3>
            </div>
            <span className="font-display text-[15px] font-bold text-[#02060C] tabular-nums shrink-0">
              ₹{dish.price}
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#02060C]/85">
            <span className="w-[18px] h-[18px] rounded-full bg-[#1BA672] text-white inline-flex items-center justify-center shrink-0">
              <Star className="w-2.5 h-2.5" fill="currentColor" />
            </span>
            <span className="tabular-nums">{dish.rating.toFixed(1)}</span>
            <span className="text-[#686B78]">·</span>
            <span className="text-[#686B78] font-normal truncate">{dish.restaurant}</span>
          </div>

          <p className="text-[12px] text-[#686B78] truncate">
            {dish.area} · {dish.cuisineRegion} · {dish.confidence === 'VERIFIED' ? 'Verified' : 'Estimated'}
          </p>
        </div>

        {/* Actions row */}
        <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#F0F0F2]">
          <span className="text-[12px] text-[#686B78] tabular-nums">
            Spice {dish.vec.spice.toFixed(1)}/10
          </span>

          {quantity === 0 ? (
            <button
              type="button"
              onClick={() => onUpdateQty(dish, 1)}
              className="h-9 min-w-[92px] px-4 rounded-lg bg-white border border-[#1BA672]/50 text-[#1BA672] font-display text-[13px] font-extrabold tracking-wide hover:bg-[#F3FAF7] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1BA672]"
            >
              ADD
            </button>
          ) : (
            <div className="h-9 min-w-[92px] rounded-lg bg-white border border-[#1BA672] flex items-center justify-between overflow-hidden">
              <button
                type="button"
                aria-label={`Remove one ${dish.name}`}
                onClick={() => onUpdateQty(dish, quantity - 1)}
                className="w-8 h-full flex items-center justify-center text-[#1BA672] hover:bg-[#F3FAF7] cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#1BA672]"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="text-[13px] font-extrabold text-[#1BA672] tabular-nums">
                {quantity}
              </span>
              <button
                type="button"
                aria-label={`Add one more ${dish.name}`}
                onClick={() => onUpdateQty(dish, quantity + 1)}
                className="w-8 h-full flex items-center justify-center text-[#1BA672] hover:bg-[#F3FAF7] cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#1BA672]"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Stage 02 Choose — Mandatory Swiggy Builders Club attribution badge with full 8px clear space */}
      <div className="px-2 py-1 border-t border-[#F0F0F2] bg-[#FAFAFB] flex items-center">
        <SwiggyAttributionBadge size="compact" tone="light" className="bg-transparent" />
      </div>
    </article>
  );
};
