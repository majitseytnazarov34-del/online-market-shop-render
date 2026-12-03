import React from 'react';
import { KARAKALPAKSTAN_FLAG_DATA_URI } from '../../assets/karakalpakstanFlag.ts';
import type { LandingLanguage } from '../../lib/landingLanguage.ts';

interface LandingLanguageFlagProps {
  language: LandingLanguage;
  /** Flag height in px (width is 2:1) */
  size?: number;
  title?: string;
  className?: string;
}

/** Small flag for a site-owner stream landing language: 🇺🇿 Uzbek or the Karakalpakstan flag. */
export const LandingLanguageFlag: React.FC<LandingLanguageFlagProps> = ({ language, size = 14, title, className = '' }) => {
  if (language === 'kaa') {
    return (
      <img
        src={KARAKALPAKSTAN_FLAG_DATA_URI}
        alt={title || 'Qaraqalpaqsha'}
        title={title}
        width={size * 2}
        height={size}
        style={{ width: size * 2, height: size }}
        className={`inline-block rounded-[2px] object-cover ring-1 ring-black/10 dark:ring-white/15 shrink-0 ${className}`}
      />
    );
  }
  return (
    <span
      role="img"
      aria-label={title || 'O‘zbekcha'}
      title={title}
      style={{ fontSize: size + 2, lineHeight: 1 }}
      className={`inline-block shrink-0 ${className}`}
    >
      🇺🇿
    </span>
  );
};
