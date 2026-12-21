import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Mail, X } from 'lucide-react';
import { signInWithGooglePopup } from '../lib/firebase';
import type { SwiggyUser } from '../shared/swiggyTypes';

interface AuthDrawerProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, user: SwiggyUser) => Promise<void>;
}

/**
 * TasteMap AI Authentication Drawer.
 * Intentionally kept strictly separate from the Swiggy attribution badge so
 * sign-in controls belong clearly to TasteMap AI.
 */
export const AuthDrawer: React.FC<AuthDrawerProps> = ({
  open,
  onClose,
  onAuthenticated,
}) => {
  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [busyGoogle, setBusyGoogle] = useState(false);
  const [busyOtp, setBusyOtp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [previewCode, setPreviewCode] = useState<string | null>(null);

  if (!open) return null;

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    setBusyGoogle(true);
    try {
      const idToken = await signInWithGooglePopup();
      const res = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Google sign-in failed.');
      await onAuthenticated(data.token, data.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.');
    } finally {
      setBusyGoogle(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setPreviewCode(null);
    setBusyOtp(true);
    try {
      const res = await fetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not send OTP.');
      setNotice(data.message);
      if (data.previewCode) setPreviewCode(data.previewCode);
      setStep('otp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send verification code.');
    } finally {
      setBusyOtp(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusyOtp(true);
    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), otp: otp.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid verification code.');
      await onAuthenticated(data.token, data.user);
      setStep('email');
      setOtp('');
      setPreviewCode(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusyOtp(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-[#02060C]/45 backdrop-blur-[1px]" onClick={onClose} />
      <aside
        className="relative z-10 w-full max-w-[440px] bg-white h-full shadow-2xl p-8 overflow-y-auto flex flex-col gap-6"
        aria-label="Sign in to TasteMap AI"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign-in drawer"
          className="self-start w-9 h-9 -ml-2 rounded-full hover:bg-[#F2F2F3] flex items-center justify-center text-[#02060C]/75 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102D2B]"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Distinct TasteMap AI identity header (separate from Swiggy attribution badge) */}
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#E9E9EB]">
          <div>
            <h2 className="font-display text-[28px] font-extrabold text-[#02060C] leading-tight">
              Sign In
            </h2>
            <p className="text-[13px] text-[#686B78] mt-1">
              Sync your TasteMap AI passport, saved dishes, cart, and order history.
            </p>
          </div>
          <span className="w-12 h-12 rounded-xl bg-[#102D2B] text-white font-display font-extrabold text-2xl flex items-center justify-center shrink-0">
            t
          </span>
        </div>

        {/* Primary: Continue with Gmail / Google */}
        <button
          type="button"
          disabled={busyGoogle}
          onClick={handleGoogleSignIn}
          className="w-full h-12 rounded-xl border border-[#D4D5D9] bg-white hover:bg-[#F8F8F9] flex items-center justify-center gap-3 text-[15px] font-semibold text-[#02060C] transition-colors cursor-pointer disabled:opacity-55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102D2B]"
        >
          {busyGoogle ? (
            <Loader2 className="w-5 h-5 animate-spin text-[#102D2B]" />
          ) : (
            <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
          )}
          Continue with Gmail / Google
        </button>

        <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-[#686B78]">
          <span className="flex-1 h-px bg-[#E9E9EB]" />
          <span>or email OTP</span>
          <span className="flex-1 h-px bg-[#E9E9EB]" />
        </div>

        {/* Secondary: Email + 6-digit OTP */}
        {step === 'email' ? (
          <form onSubmit={handleSendOtp} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-bold uppercase tracking-wider text-[#686B78]">
                Gmail / Email Address
              </span>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#686B78] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email address"
                  className="w-full h-12 pl-10 pr-4 rounded-xl border border-[#D4D5D9] text-[14px] text-[#02060C] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#102D2B]"
                />
              </div>
            </label>
            <button
              type="submit"
              disabled={busyOtp || !email.trim()}
              className="w-full h-12 rounded-xl bg-[#102D2B] hover:bg-[#194440] text-white font-display text-[14px] font-extrabold tracking-wide transition-colors cursor-pointer disabled:opacity-55 inline-flex items-center justify-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102D2B]"
            >
              {busyOtp && <Loader2 className="w-4 h-4 animate-spin" />}
              Send Verification Code
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div className="text-sm text-[#02060C]/85">
              Enter the 6-digit code sent to <strong>{email}</strong>{' '}
              <button
                type="button"
                onClick={() => {
                  setStep('email');
                  setOtp('');
                  setPreviewCode(null);
                  setNotice(null);
                }}
                className="text-[#FF5200] font-semibold hover:underline cursor-pointer"
              >
                Change
              </button>
            </div>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              required
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="6-digit OTP"
              className="w-full h-12 px-4 rounded-xl border border-[#D4D5D9] text-center font-mono text-xl font-bold tracking-[0.35em] focus-visible:outline-2 focus-visible:outline-[#102D2B]"
            />
            <button
              type="submit"
              disabled={busyOtp || otp.length !== 6}
              className="w-full h-12 rounded-xl bg-[#102D2B] hover:bg-[#194440] text-white font-display text-[14px] font-extrabold tracking-wide transition-colors cursor-pointer disabled:opacity-55 inline-flex items-center justify-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102D2B]"
            >
              {busyOtp && <Loader2 className="w-4 h-4 animate-spin" />}
              Verify &amp; Sign In
            </button>
          </form>
        )}

        {notice && (
          <div className="rounded-xl bg-[#FDF5EE] border border-[#FAD2BB] p-3.5 text-xs text-[#7A3514] space-y-1.5">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#FF5200] shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
            {previewCode && (
              <div className="font-mono text-sm font-bold text-[#02060C] tracking-[0.25em] pl-6">
                Preview OTP: {previewCode}
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-[#FDF2F1] border border-[#F5C6C2] p-3.5 text-xs text-[#B9382C] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <p className="text-[11px] text-[#686B78] leading-relaxed mt-auto">
          TasteMap AI is an independent student food-discovery application that integrates with Swiggy&apos;s ordering flow.
        </p>
      </aside>
    </div>
  );
};
