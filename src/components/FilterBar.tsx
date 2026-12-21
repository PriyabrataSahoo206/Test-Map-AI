import React from 'react';
import { X } from 'lucide-react';

export interface ActiveFilters {
  category: string;
  diet: string;
  priceRange: 'all' | 'under_150' | '150_300';
  minRating: number;
  fastDelivery: boolean;
  sort: 'tastematch' | 'rating' | 'delivery_time' | 'price_asc' | 'price_desc';
}

interface FilterBarProps {
  filters: ActiveFilters;
  activeCount: number;
  onChange: (patch: Partial<ActiveFilters>) => void;
  onClearAll: () => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  filters,
  activeCount,
  onChange,
  onClearAll,
}) => {
  const chipCls = (active: boolean) =>
    `h-9 px-3.5 rounded-full text-[13px] font-semibold border whitespace-nowrap inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF5200] ${
      active
        ? 'bg-[#FFEDE3] border-[#FAD2BB] text-[#02060C]'
        : 'bg-white border-[#E9E9EB] text-[#02060C]/80 hover:border-[#02060C]/30'
    }`;

  return (
    <div className="sticky top-20 z-30 bg-white/95 backdrop-blur-sm py-3.5 border-b border-[#E9E9EB]">
      <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => onChange({ minRating: filters.minRating >= 4.4 ? 0 : 4.4 })}
          className={chipCls(filters.minRating >= 4.4)}
        >
          Ratings 4.0+
        </button>

        <button
          type="button"
          onClick={() => onChange({ diet: filters.diet === 'pure-veg' ? 'all' : 'pure-veg' })}
          className={chipCls(filters.diet === 'pure-veg')}
        >
          Pure Veg
        </button>

        <button
          type="button"
          onClick={() =>
            onChange({ priceRange: filters.priceRange === 'under_150' ? 'all' : 'under_150' })
          }
          className={chipCls(filters.priceRange === 'under_150')}
        >
          Under ₹150
        </button>

        <button
          type="button"
          onClick={() =>
            onChange({ priceRange: filters.priceRange === '150_300' ? 'all' : '150_300' })
          }
          className={chipCls(filters.priceRange === '150_300')}
        >
          ₹150–₹300
        </button>

        <button
          type="button"
          onClick={() => onChange({ sort: 'tastematch' })}
          className={chipCls(filters.sort === 'tastematch')}
        >
          Best TasteMatch
        </button>

        <button
          type="button"
          onClick={() => onChange({ fastDelivery: !filters.fastDelivery })}
          className={chipCls(filters.fastDelivery)}
        >
          Fast Delivery
        </button>

        {activeCount > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="h-9 px-3 rounded-full text-[12px] font-bold text-[#FF5200] hover:bg-[#FFEDE3] whitespace-nowrap inline-flex items-center gap-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF5200]"
          >
            <X className="w-3.5 h-3.5" />
            Clear
          </button>
        )}
      </div>
    </div>
  );
};
