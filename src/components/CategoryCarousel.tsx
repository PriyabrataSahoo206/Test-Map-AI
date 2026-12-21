import React, { useRef } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { SwiggyCategory } from '../shared/swiggyTypes';

interface CategoryCarouselProps {
  categories: SwiggyCategory[];
  selectedCategory: string;
  onSelectCategory: (categoryId: string) => void;
}

export const CategoryCarousel: React.FC<CategoryCarouselProps> = ({
  categories,
  selectedCategory,
  onSelectCategory,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  const scrollBy = (delta: number) => {
    scrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  return (
    <section className="py-6 border-b border-black/8">
      <div className="flex items-center justify-between mb-5">
        <h2 className="font-display text-[22px] sm:text-[24px] font-extrabold tracking-tight text-[#02060C]/92 leading-[1.1]">
          What&apos;s on your mind?
        </h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => scrollBy(-320)}
            aria-label="Scroll categories left"
            className="w-8 h-8 rounded-full bg-[#F2F2F3] hover:bg-[#FFEDE3] text-[#02060C]/80 flex items-center justify-center transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollBy(320)}
            aria-label="Scroll categories right"
            className="w-8 h-8 rounded-full bg-[#F2F2F3] hover:bg-[#FFEDE3] text-[#02060C]/80 flex items-center justify-center transition-colors cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex items-start gap-6 sm:gap-9 overflow-x-auto no-scrollbar pb-2"
      >
        {categories.map((cat) => {
          const isActive = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSelectCategory(isActive ? 'all' : cat.id)}
              className="group flex flex-col items-center gap-2.5 shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#FF5200] rounded-xl"
            >
              <div
                className={`w-24 h-24 sm:w-[116px] sm:h-[116px] rounded-full overflow-hidden transition-all duration-200 ${
                  isActive
                    ? 'ring-3 ring-[#FF5200] ring-offset-2'
                    : 'ring-1 ring-black/6 group-hover:scale-105'
                }`}
              >
                <img
                  src={cat.imageUrl}
                  alt={cat.label}
                  className="w-full h-full object-cover"
                />
              </div>
              <span
                className={`text-[14px] font-semibold leading-tight transition-colors ${
                  isActive ? 'text-[#FF5200]' : 'text-[#02060C]/75 group-hover:text-[#02060C]'
                }`}
              >
                {cat.label}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
