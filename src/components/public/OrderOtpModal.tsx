import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import type { TranslationDictionary } from '../../i18n/types.ts';
import { fillOperatorCodes, normalizeOtpChannel, OTP_CODE_LENGTH } from '../../lib/phoneSecurity.ts';

type PublicTexts = TranslationDictionary['public'];

interface OrderOtpModalProps {
  productId: number;
  productSlug: string;
  otpChannel?: string;
  phoneNumber: string;
  texts: PublicTexts;
  /** Localizes a raw (Uzbek) server message for the current landing language. */
  translateServerMessage?: (message: string) => string;
  /** Token is null when the server says this product needs no code. */
  onVerified: (otpToken: string | null) => void;
  onClose: () => void;
}

interface JsonResult {
  ok: boolean;
  status: number;
  data: any;
}

async function postJson(url: string, body: unknown): Promise<JsonResult> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: {} };
  }
}

const fill = (template: string, values: Record<string, string | number>) =>
  Object.entries(values).reduce((acc, [k, v]) => acc.split(`{${k}}`).join(String(v)), template);

export function OrderOtpModal({
  productId,
  productSlug,
  otpChannel,
  phoneNumber,
  texts,
  translateServerMessage,
  onVerified,
  onClose,
}: OrderOtpModalProps) {
  const [sending, setSending] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [testCode, setTestCode] = useState<string | null>(null);
  const [channel, setChannel] = useState(normalizeOtpChannel(otpChannel));
  const [resendLeft, setResendLeft] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestedRef = useRef(false);

  const channelLabel =
    channel === 'telegram' ? texts.otpChannelTelegram : channel === 'hybrid' ? texts.otpChannelHybrid : texts.otpChannelSms;

  const messageFor = useCallback(
    (data: any): string => {
      switch (data?.code) {
        case 'PHONE_OPERATOR':
          return fillOperatorCodes(texts.errPhoneOperator);
        case 'PHONE_PATTERN':
          return texts.errPhonePattern;
        case 'PHONE_FORMAT':
          return texts.errPhoneInvalid;
        case 'OTP_INVALID':
          return typeof data.attemptsLeft === 'number'
            ? fill(texts.otpErrInvalidLeft, { N: data.attemptsLeft })
            : texts.otpErrInvalid;
        case 'OTP_EXPIRED':
          return texts.otpErrExpired;
        case 'OTP_TOO_MANY_ATTEMPTS':
          return texts.otpErrTooMany;
        case 'OTP_LIMIT':
        case 'OTP_COOLDOWN':
          return fill(texts.otpErrLimit, { N: Number(data.retryAfter) || 60 });
        default: {
          const raw = typeof data?.error === 'string' ? data.error : '';
          return (raw && translateServerMessage ? translateServerMessage(raw) : raw) || texts.errOrderFailed;
        }
      }
    },
    [texts, translateServerMessage]
  );

  const sendCode = useCallback(async () => {
    setSending(true);
    setError(null);
    const { ok, data } = await postJson('/api/leads/otp/request', {
      productId,
      productSubdomain: productSlug,
      phoneNumber,
    });
    setSending(false);
    if (!ok) {
      setError(messageFor(data));
      if (data?.code === 'OTP_COOLDOWN') setResendLeft(Number(data.retryAfter) || 60);
      return;
    }
    if (data.required === false) {
      onVerified(null);
      return;
    }
    setChannel(normalizeOtpChannel(data.channel));
    setTestCode(data.testMode && typeof data.testCode === 'string' ? data.testCode : null);
    setResendLeft(Number(data.resendIn) || 60);
    setCode('');
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [productId, productSlug, phoneNumber, messageFor, onVerified]);

  useEffect(() => {
    if (requestedRef.current) return;
    requestedRef.current = true;
    void sendCode();
  }, [sendCode]);

  useEffect(() => {
    if (resendLeft <= 0) return;
    const id = window.setTimeout(() => setResendLeft(s => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [resendLeft]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifying) return;
    if (!new RegExp(`^\\d{${OTP_CODE_LENGTH}}$`).test(code)) {
      setError(texts.otpErrCodeFormat);
      return;
    }
    setVerifying(true);
    setError(null);
    const { ok, data } = await postJson('/api/leads/otp/verify', {
      productId,
      productSubdomain: productSlug,
      phoneNumber,
      code,
    });
    setVerifying(false);
    if (ok && typeof data.otpToken === 'string') {
      onVerified(data.otpToken);
      return;
    }
    setError(messageFor(data));
    setCode('');
    inputRef.current?.focus();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/55 dark:bg-[#0F0F12]/85 backdrop-blur-md"
      data-testid="otp-modal"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="otp-modal-title"
        className="relative w-full max-w-sm rounded-3xl bg-white dark:bg-[#19191F] border border-slate-200 dark:border-white/[0.08] shadow-2xl p-5 sm:p-6"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={texts.otpCancel}
          className="absolute top-3 right-3 p-2 rounded-full text-slate-500 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-white/[0.06] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex flex-col items-center text-center gap-2">
          <span className="w-12 h-12 rounded-2xl bg-brand-50 dark:bg-brand-950 text-brand-700 dark:text-brand-300 flex items-center justify-center">
            <ShieldCheck className="w-6 h-6" />
          </span>
          <h3 id="otp-modal-title" className="text-lg font-black text-slate-900 dark:text-white">
            {texts.otpTitle}
          </h3>
          <p className="text-sm text-slate-600 dark:text-zinc-300 leading-snug" data-testid="otp-sent-to">
            {sending ? texts.otpSending : fill(texts.otpSentTo, { phone: phoneNumber, channel: channelLabel })}
          </p>
        </div>

        {testCode && (
          <p
            data-testid="otp-test-code"
            className="mt-3 text-xs text-center font-semibold rounded-xl px-3 py-2 bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30"
          >
            {fill(texts.otpTestModeNotice, { code: testCode })}
          </p>
        )}

        <form onSubmit={handleVerify} className="mt-4 space-y-3">
          <label htmlFor="otp-code" className="block text-xs font-bold text-slate-700 dark:text-zinc-300">
            {texts.otpCodeLabel}
          </label>
          <input
            id="otp-code"
            ref={inputRef}
            data-testid="otp-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={OTP_CODE_LENGTH}
            value={code}
            disabled={sending}
            onChange={e => {
              setCode(e.target.value.replace(/\D/g, '').slice(0, OTP_CODE_LENGTH));
              if (error) setError(null);
            }}
            placeholder="• • • •"
            className="w-full text-center tracking-[0.6em] text-2xl font-black bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-2xl px-3 py-3 text-slate-900 dark:text-white focus:outline-none focus:border-brand-600"
          />

          {error && (
            <p role="alert" data-testid="otp-error" className="text-xs font-semibold text-red-600 dark:text-red-400 text-center">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={sending || verifying || code.length !== OTP_CODE_LENGTH}
            data-testid="otp-confirm"
            className="w-full min-h-[48px] rounded-2xl bg-brand-700 hover:bg-brand-800 text-white font-black text-sm uppercase tracking-wide disabled:opacity-50 cursor-pointer transition"
          >
            {verifying ? texts.otpVerifying : texts.otpConfirm}
          </button>

          <button
            type="button"
            onClick={() => void sendCode()}
            disabled={sending || resendLeft > 0}
            data-testid="otp-resend"
            className="w-full text-xs font-bold text-brand-700 dark:text-brand-300 disabled:text-slate-400 dark:disabled:text-zinc-500 cursor-pointer disabled:cursor-default"
          >
            {resendLeft > 0 ? fill(texts.otpResendIn, { N: resendLeft }) : texts.otpResend}
          </button>
        </form>
      </div>
    </div>
  );
}
