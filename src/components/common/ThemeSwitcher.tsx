import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import { useTheme, type ThemeMode } from '../../theme/ThemeContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { uz } from '../../i18n/translations/uz';

interface ThemeSwitcherProps {
  compact?: boolean;
  iconOnlyOnMobile?: boolean;
  forceLanguage?: 'uz';
  className?: string;
}

function SunStickerIcon({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`${className} shrink-0`}
    >
      <circle cx="12" cy="12" r="4.5" fill="#facc15" stroke="#f59e0b" strokeWidth="1.8" />
      <path
        d="M12 2.5v2.2M12 19.3v2.2M4.93 4.93l1.56 1.56M17.51 17.51l1.56 1.56M2.5 12h2.2M19.3 12h2.2M4.93 19.07l1.56-1.56M17.51 6.49l1.56-1.56"
        stroke="#f59e0b"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function MoonStarStickerIcon({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`${className} shrink-0`}
    >
      <path
        d="M20.2 14.3A8.2 8.2 0 0 1 9.7 3.8a8.5 8.5 0 1 0 10.5 10.5Z"
        fill="#38bdf8"
        fillOpacity="0.25"
        stroke="#38bdf8"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M17.5 4.2l.65 1.45 1.45.65-1.45.65-.65 1.45-.65-1.45-1.45-.65 1.45-.65.65-1.45Z"
        fill="#818cf8"
      />
    </svg>
  );
}

export function ThemeSwitcher({
  compact = false,
  iconOnlyOnMobile = false,
  forceLanguage,
  className = '',
}: ThemeSwitcherProps) {
  const { themeMode, setThemeMode } = useTheme();
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const dict = forceLanguage === 'uz' ? uz.theme : t.theme;

  const options: Array<{
    mode: ThemeMode;
    label: string;
    Icon: React.FC<{ className?: string }>;
  }> = [
    { mode: 'dark', label: dict.dark, Icon: MoonStarStickerIcon },
    { mode: 'light', label: dict.light, Icon: SunStickerIcon },
  ];

  const currentOption = options.find(opt => opt.mode === themeMode) || options[0];
  const ActiveIcon = currentOption.Icon;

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
        aria-label={dict.ariaLabel}
        title={currentOption.label}
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-900 dark:bg-[#2a2b33] dark:hover:bg-[#343640] dark:border-[#434654] dark:text-white font-bold shadow-xs transition cursor-pointer select-none whitespace-nowrap shrink-0 ${
          compact ? 'px-2.5 py-1.5 text-[11px] min-h-[34px]' : 'px-3 py-1.5 text-xs min-h-[36px]'
        }`}
      >
        <ActiveIcon className="w-3.5 h-3.5" />
        <span className={iconOnlyOnMobile ? 'hidden sm:inline leading-none' : 'leading-none'}>
          {currentOption.label}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-600 dark:text-zinc-300 transition-transform duration-150 shrink-0 ${
            isOpen ? 'rotate-180 text-amber-600 dark:text-amber-400' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          aria-label={dict.ariaLabel}
          className="absolute right-0 mt-1.5 z-[60] min-w-[152px] max-w-[calc(100vw-1rem)] rounded-xl bg-white dark:bg-[#1e1f24] border border-slate-300 dark:border-[#434654] shadow-2xl ring-1 ring-black/5 dark:ring-white/10 p-1 flex flex-col gap-0.5"
        >
          {options.map(({ mode, label, Icon }) => {
            const isActive = themeMode === mode;
            return (
              <button
                key={mode}
                type="button"
                role="option"
                aria-selected={isActive}
                onClick={() => {
                  setThemeMode(mode);
                  setIsOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer select-none ${
                  isActive
                    ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-200 dark:hover:bg-[#26272e] dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon className="w-3.5 h-3.5" />
                  <span className="whitespace-nowrap">{label}</span>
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
