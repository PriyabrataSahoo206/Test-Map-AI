import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  LogOut,
  MapPin,
  Package,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  User,
} from 'lucide-react';
import type { SwiggyUser } from '../shared/swiggyTypes';

interface NavbarProps {
  selectedArea: string;
  selectedAddressLabel: string;
  searchText: string;
  onSearchChange: (val: string) => void;
  onOpenLocation: () => void;
  onOpenPassport: () => void;
  onOpenOrders: () => void;
  onOpenAuth: () => void;
  onOpenCart: () => void;
  onLogout: () => void;
  user: SwiggyUser | null;
  cartCount: number;
}

export const Navbar: React.FC<NavbarProps> = ({
  selectedArea,
  selectedAddressLabel,
  searchText,
  onSearchChange,
  onOpenLocation,
  onOpenPassport,
  onOpenOrders,
  onOpenAuth,
  onOpenCart,
  onLogout,
  user,
  cartCount,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <header className="sticky top-0 z-40 h-20 bg-white border-b border-[#E9E9EB]">
      <div className="max-w-[1280px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
        {/* Left: Distinct TasteMap AI Brand Mark + Delivery Location Selector */}
        <div className="flex items-center gap-3 sm:gap-6 min-w-0">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex items-center gap-2.5 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102D2B] rounded-lg"
            aria-label="TasteMap AI home"
          >
            <span className="w-9 h-9 rounded-[10px] bg-[#102D2B] text-white font-display font-extrabold text-lg flex items-center justify-center shrink-0">
              t
            </span>
            <span className="flex flex-col leading-none">
              <span className="font-display text-[19px] font-extrabold tracking-tight text-[#102D2B]">
                TasteMap <span className="text-[#FF5200]">AI</span>
              </span>
              <span className="text-[10px] font-semibold tracking-wider uppercase text-[#686B78] mt-0.5 hidden sm:block">
                Palate Discovery
              </span>
            </span>
          </a>

          <button
            type="button"
            onClick={onOpenLocation}
            className="group flex items-center gap-1.5 min-w-0 text-left py-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102D2B] rounded-md"
          >
            <MapPin className="w-4 h-4 text-[#FF5200] shrink-0" />
            <span className="text-[13px] font-bold text-[#02060C]/92 border-b border-[#02060C]/40 group-hover:text-[#FF5200] group-hover:border-[#FF5200] transition-colors whitespace-nowrap">
              {selectedArea === 'All Areas' ? 'All Areas' : selectedArea}
            </span>
            <span className="text-[12px] text-[#686B78] truncate max-w-[130px] md:max-w-[180px] hidden xl:inline">
              {selectedAddressLabel}
            </span>
            <ChevronDown className="w-4 h-4 text-[#FF5200] shrink-0" />
          </button>
        </div>

        {/* Center/Right: Search + Taste Passport + Orders + Sign In / Profile + Cart */}
        <nav className="flex items-center gap-2 sm:gap-4 shrink-0" aria-label="Primary">
          <div className="relative hidden lg:flex items-center">
            <Search className="w-4 h-4 text-[#686B78] absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search dishes or ingredients…"
              aria-label="Search dishes or ingredients"
              className="w-52 xl:w-64 h-10 pl-9 pr-3 rounded-lg bg-[#F5F5F6] border border-transparent text-[13px] text-[#02060C] placeholder:text-[#686B78] focus:outline-none focus:bg-white focus:border-[#102D2B]"
            />
          </div>

          <button
            type="button"
            onClick={onOpenPassport}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-[13px] font-semibold text-[#02060C]/85 hover:bg-[#FDF5EE] hover:text-[#FF5200] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102D2B]"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span className="hidden md:inline">Taste Passport</span>
          </button>

          <button
            type="button"
            onClick={onOpenOrders}
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-[13px] font-semibold text-[#02060C]/85 hover:bg-[#FDF5EE] hover:text-[#FF5200] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102D2B]"
          >
            <Package className="w-4 h-4" />
            <span className="hidden md:inline">Orders</span>
          </button>

          {user ? (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="flex items-center gap-2 px-2 py-1.5 rounded-lg text-[13px] font-semibold text-[#02060C]/90 hover:bg-[#F5F5F6] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102D2B]"
              >
                {user.photoUrl ? (
                  <img
                    src={user.photoUrl}
                    alt={user.displayName}
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-full object-cover border border-[#E9E9EB]"
                  />
                ) : (
                  <span className="w-7 h-7 rounded-full bg-[#102D2B] text-white font-bold text-xs flex items-center justify-center">
                    {user.displayName.charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="hidden md:inline max-w-[100px] truncate">
                  {user.displayName.split(' ')[0]}
                </span>
                <ChevronDown className="w-3.5 h-3.5 hidden md:inline" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2.5 w-56 bg-white rounded-xl shadow-[0_12px_36px_rgba(2,6,12,0.14)] border border-[#E9E9EB] py-2 z-50">
                  <div className="px-4 py-2 border-b border-[#E9E9EB]">
                    <div className="text-sm font-bold text-[#02060C]/92 truncate">{user.displayName}</div>
                    <div className="text-xs text-[#686B78] truncate">{user.email}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenOrders();
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-[#02060C]/85 hover:bg-[#FDF5EE] hover:text-[#FF5200] flex items-center gap-2.5 cursor-pointer"
                  >
                    <Package className="w-4 h-4" />
                    Orders &amp; Tracker
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenPassport();
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-[#02060C]/85 hover:bg-[#FDF5EE] hover:text-[#FF5200] flex items-center gap-2.5 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                    Taste Passport
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-[#B9382C] hover:bg-[#FDF2F1] flex items-center gap-2.5 cursor-pointer border-t border-[#E9E9EB] mt-1"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E9E9EB] text-[13px] font-semibold text-[#02060C]/90 hover:border-[#102D2B] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102D2B]"
            >
              <User className="w-4 h-4" />
              <span className="hidden sm:inline">Sign In</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCart}
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-[13px] font-bold text-[#02060C]/92 hover:bg-[#FDF5EE] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF5200]"
            aria-label={`Cart with ${cartCount} items`}
          >
            <ShoppingBag className={`w-4 h-4 ${cartCount > 0 ? 'text-[#FF5200]' : ''}`} />
            <span className="hidden sm:inline">Cart</span>
            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#FF5200] text-white text-[11px] font-bold flex items-center justify-center tabular-nums">
              {cartCount}
            </span>
          </button>
        </nav>
      </div>
    </header>
  );
};
