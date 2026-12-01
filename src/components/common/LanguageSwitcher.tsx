import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import type { Language } from '../../i18n/types';

function UzFlag({ className = 'w-4 h-3' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 16"
      className={`${className} rounded-[2px] shrink-0 shadow-xs ring-1 ring-black/10 dark:ring-white/15`}
      aria-hidden="true"
    >
      <rect width="24" height="5" y="0" fill="#0099B5" />
      <rect width="24" height="0.7" y="5" fill="#CE1126" />
      <rect width="24" height="4.6" y="5.7" fill="#FFFFFF" />
      <rect width="24" height="0.7" y="10.3" fill="#CE1126" />
      <rect width="24" height="5" y="11" fill="#1EB53A" />
      <circle cx="3.4" cy="2.5" r="1.45" fill="#FFFFFF" />
      <circle cx="3.95" cy="2.5" r="1.2" fill="#0099B5" />
      <circle cx="6.2" cy="1.5" r="0.35" fill="#FFFFFF" />
      <circle cx="7.4" cy="1.5" r="0.35" fill="#FFFFFF" />
      <circle cx="8.6" cy="1.5" r="0.35" fill="#FFFFFF" />
      <circle cx="6.2" cy="2.6" r="0.35" fill="#FFFFFF" />
      <circle cx="7.4" cy="2.6" r="0.35" fill="#FFFFFF" />
      <circle cx="8.6" cy="2.6" r="0.35" fill="#FFFFFF" />
      <circle cx="7.4" cy="3.7" r="0.35" fill="#FFFFFF" />
      <circle cx="8.6" cy="3.7" r="0.35" fill="#FFFFFF" />
    </svg>
  );
}

function RuFlag({ className = 'w-4 h-3' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 16"
      className={`${className} rounded-[2px] shrink-0 shadow-xs ring-1 ring-black/10 dark:ring-white/15`}
      aria-hidden="true"
    >
      <rect width="24" height="5.34" y="0" fill="#FFFFFF" />
      <rect width="24" height="5.34" y="5.33" fill="#0039A6" />
      <rect width="24" height="5.34" y="10.66" fill="#D52B1E" />
    </svg>
  );
}

function EnFlag({ className = 'w-4 h-3' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 16"
      className={`${className} rounded-[2px] shrink-0 shadow-xs ring-1 ring-black/10 dark:ring-white/15`}
      aria-hidden="true"
    >
      <rect width="24" height="16" fill="#012169" />
      <path d="M0,0 L24,16 M24,0 L0,16" stroke="#FFFFFF" strokeWidth="3.2" />
      <path d="M0,0 L24,16 M24,0 L0,16" stroke="#C8102E" strokeWidth="1.6" />
      <path d="M12,0 V16 M0,8 H24" stroke="#FFFFFF" strokeWidth="4.8" />
      <path d="M12,0 V16 M0,8 H24" stroke="#C8102E" strokeWidth="2.8" />
    </svg>
  );
}

const LANGUAGES: Array<{
  code: Language;
  label: string;
  nativeName: string;
  Flag: React.FC<{ className?: string }>;
}> = [
  { code: 'uz', label: 'UZ', nativeName: "O'zbek", Flag: UzFlag },
  { code: 'ru', label: 'RU', nativeName: 'Русский', Flag: RuFlag },
  { code: 'en', label: 'EN', nativeName: 'English', Flag: EnFlag },
];

interface LanguageSwitcherProps {
  compact?: boolean;
  className?: string;
}

export function LanguageSwitcher({ compact = false, className = '' }: LanguageSwitcherProps) {
  const { language, setLanguage, t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const currentLang = LANGUAGES.find(l => l.code === language) || LANGUAGES[0];
  const ActiveFlag = currentLang.Flag;

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className={`relative inline-block shrink-0 z-40 ${className}`}>
      <button
        type="button"
        onClick={() => setIsOpen(prev => !prev)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={t.common.selectLanguage}
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-900 dark:bg-[#2a2b33] dark:hover:bg-[#343640] dark:border-[#434654] dark:text-white font-bold shadow-xs transition cursor-pointer select-none whitespace-nowrap shrink-0 ${
          compact ? 'px-2.5 py-1.5 text-[11px] min-h-[34px]' : 'px-3 py-1.5 text-xs min-h-[36px]'
        }`}
      >
        <ActiveFlag className={compact ? 'w-4 h-3' : 'w-4 h-3'} />
        <span className="leading-none tracking-wide">{currentLang.label}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-600 dark:text-zinc-300 transition-transform duration-150 shrink-0 ${
            isOpen ? 'rotate-180 text-amber-600 dark:text-amber-400' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          aria-label={t.common.selectLanguage}
          className="absolute right-0 mt-1.5 z-[60] min-w-[136px] max-w-[calc(100vw-1rem)] rounded-xl bg-white dark:bg-[#1e1f24] border border-slate-300 dark:border-[#434654] shadow-2xl ring-1 ring-black/5 dark:ring-white/10 p-1 flex flex-col gap-0.5"
        >
          {LANGUAGES.map(({ code, label, nativeName, Flag }) => {
            const isActive = language === code;
            return (
              <button
                key={code}
                type="button"
                role="option"
                aria-selected={isActive}
                onClick={() => {
                  setLanguage(code);
                  setIsOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer select-none ${
                  isActive
                    ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-200 dark:hover:bg-[#26272e] dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Flag className="w-4 h-3" />
                  <span className="font-bold tracking-wide">{label}</span>
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400 font-normal truncate">{nativeName}</span>
                </span>
                {isActive && <Check className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
