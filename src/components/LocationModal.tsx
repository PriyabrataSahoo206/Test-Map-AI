import React, { useState } from 'react';
import { Check, MapPin, Plus, X } from 'lucide-react';
import type { SavedAddress } from '../shared/swiggyTypes';

interface LocationModalProps {
  open: boolean;
  onClose: () => void;
  areas: string[];
  selectedArea: string;
  selectedAddressLabel: string;
  savedAddresses: SavedAddress[];
  isSignedIn: boolean;
  onSelectLocation: (area: string, label: string) => void;
  onSaveAddress: (address: Omit<SavedAddress, 'id'>) => Promise<void>;
}

export const LocationModal: React.FC<LocationModalProps> = ({
  open,
  onClose,
  areas,
  selectedArea,
  savedAddresses,
  isSignedIn,
  onSelectLocation,
  onSaveAddress,
}) => {
  const [label, setLabel] = useState('');
  const [details, setDetails] = useState('');
  const [addrArea, setAddrArea] = useState(areas[0] || 'Koramangala');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !details.trim()) return;
    setSaving(true);
    try {
      await onSaveAddress({ label: label.trim(), area: addrArea, details: details.trim() });
      onSelectLocation(addrArea, details.trim());
      setLabel('');
      setDetails('');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="fixed inset-0 bg-[#02060C]/45 backdrop-blur-[1px]" onClick={onClose} />
      <aside className="relative z-10 w-full max-w-[420px] bg-white h-full shadow-2xl p-6 overflow-y-auto flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-extrabold text-[#02060C]/92">
            Choose delivery location
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close location drawer"
            className="w-9 h-9 rounded-full hover:bg-[#F2F2F3] flex items-center justify-center text-[#02060C]/70 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-[#686B78]">
            Live Database Areas
          </div>
          <button
            type="button"
            onClick={() => {
              onSelectLocation('All Areas', 'Showing all active kitchens');
              onClose();
            }}
            className={`w-full text-left px-4 py-3 rounded-xl border flex items-center justify-between transition-colors cursor-pointer ${
              selectedArea === 'All Areas'
                ? 'bg-[#FFEDE3] border-[#FAD2BB] text-[#FF5200]'
                : 'border-black/10 hover:bg-[#FDF5EE] text-[#02060C]/90'
            }`}
          >
            <span className="flex items-center gap-2.5 text-sm font-semibold">
              <MapPin className="w-4 h-4 text-[#FF5200]" />
              All Areas (Bhubaneswar &amp; Partner Hubs)
            </span>
            {selectedArea === 'All Areas' && <Check className="w-4 h-4" />}
          </button>

          {areas.map((area) => {
            const active = selectedArea === area;
            return (
              <button
                key={area}
                type="button"
                onClick={() => {
                  onSelectLocation(area, `Delivering in ${area}`);
                  onClose();
                }}
                className={`w-full text-left px-4 py-3 rounded-xl border flex items-center justify-between transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#FFEDE3] border-[#FAD2BB] text-[#FF5200]'
                    : 'border-black/10 hover:bg-[#FDF5EE] text-[#02060C]/90'
                }`}
              >
                <span className="flex items-center gap-2.5 text-sm font-semibold">
                  <MapPin className="w-4 h-4 text-[#686B78]" />
                  {area}
                </span>
                {active && <Check className="w-4 h-4" />}
              </button>
            );
          })}
        </div>

        {savedAddresses.length > 0 && (
          <div className="space-y-2 pt-3 border-t border-black/8">
            <div className="text-xs font-bold uppercase tracking-wider text-[#686B78]">
              Saved Addresses
            </div>
            {savedAddresses.map((addr) => (
              <button
                key={addr.id}
                type="button"
                onClick={() => {
                  onSelectLocation(addr.area, `${addr.label} · ${addr.details}`);
                  onClose();
                }}
                className="w-full text-left px-4 py-3 rounded-xl border border-black/10 hover:border-[#FAD2BB] hover:bg-[#FDF5EE] cursor-pointer"
              >
                <div className="text-sm font-bold text-[#02060C]/92">{addr.label}</div>
                <div className="text-xs text-[#686B78] mt-0.5">
                  {addr.details} ({addr.area})
                </div>
              </button>
            ))}
          </div>
        )}

        {isSignedIn && (
          <form onSubmit={handleAdd} className="space-y-3 pt-4 border-t border-black/8">
            <div className="text-xs font-bold uppercase tracking-wider text-[#686B78]">
              Save a new address
            </div>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Label (e.g. Hostel Block B)"
              className="w-full h-11 px-3.5 rounded-lg border border-black/15 text-sm focus:outline-none focus:border-[#FF5200]"
            />
            <select
              value={addrArea}
              onChange={(e) => setAddrArea(e.target.value)}
              className="w-full h-11 px-3.5 rounded-lg border border-black/15 text-sm focus:outline-none focus:border-[#FF5200]"
            >
              {areas.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
            <input
              type="text"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Street, campus gate, or landmark"
              className="w-full h-11 px-3.5 rounded-lg border border-black/15 text-sm focus:outline-none focus:border-[#FF5200]"
            />
            <button
              type="submit"
              disabled={saving || !label.trim() || !details.trim()}
              className="w-full h-11 rounded-lg bg-[#FF5200] hover:bg-[#FC8019] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              Save address
            </button>
          </form>
        )}
      </aside>
    </div>
  );
};
