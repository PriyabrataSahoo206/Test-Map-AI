import React from 'react';

interface SwiggyAttributionBadgeProps {
  /** Standard (32x32 logo, 16px text) or Compact minimum (24x24 logo, 14px text). */
  size?: 'standard' | 'compact';
  /** Surface backing tone maintaining >= 4.5:1 text contrast. */
  tone?: 'light' | 'salt' | 'dark';
  /** Additional layout positioning classes (never overrides internal 8px clear space). */
  className?: string;
}

/**
 * Reusable badge strictly compliant with Swiggy Builders Club Brand Guidelines:
 * - Unmodified /swiggy-logo-square.png at 1:1 ratio, rounded corners = 20% of width, zero shadow/outline/filter
 * - Logo placed BEFORE exact live text "Powered by Swiggy"
 * - Decorative img (alt="" + aria-hidden="true") so screen readers announce "Powered by Swiggy" once
 * - Minimum 8px gap between mark and text + minimum 8px clear space padding on all 4 sides
 * - Own row on mobile so phrase never truncates
 */
export const SwiggyAttributionBadge: React.FC<SwiggyAttributionBadgeProps> = ({
  size = 'standard',
  tone = 'light',
  className = '',
}) => {
  const isCompact = size === 'compact';
  const imgSizeClass = isCompact ? 'w-6 h-6' : 'w-8 h-8';
  const textSizeClass = isCompact ? 'text-[14px]' : 'text-[16px]';

  const surfaceClass =
    tone === 'dark'
      ? 'bg-[#02060C] text-white'
      : tone === 'salt'
        ? 'bg-[#FFEDE3] text-[#02060C]'
        : 'bg-white text-[#02060C]';

  return (
    <div
      className={`inline-flex items-center gap-2 p-2 rounded-lg whitespace-nowrap shrink-0 max-sm:w-fit ${surfaceClass} ${className}`}
    >
      <img
        src="/swiggy-logo-square.png"
        alt=""
        aria-hidden="true"
        width={isCompact ? 24 : 32}
        height={isCompact ? 24 : 32}
        className={`${imgSizeClass} shrink-0 block object-cover rounded-[20%] opacity-100`}
        style={{ boxShadow: 'none', border: 'none', filter: 'none' }}
      />
      <span className={`${textSizeClass} font-semibold leading-none tracking-[-0.01em]`}>
        Powered by Swiggy
      </span>
    </div>
  );
};
