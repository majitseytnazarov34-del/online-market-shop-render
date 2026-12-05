import React, { useState } from 'react';
import { ShoppingBag } from 'lucide-react';
import { useBrand } from '../../brand/BrandContext.tsx';

/** Logo image (from admin settings) or the default bag icon, followed by the brand name. */
export const BrandLogo: React.FC<{ size?: 'sm' | 'md'; showName?: boolean; className?: string }> = ({
  size = 'md',
  showName = true,
  className = '',
}) => {
  const { brandName, logoUrl } = useBrand();
  const [broken, setBroken] = useState(false);
  const box = size === 'sm' ? 'h-6 w-6' : 'h-8 w-8 sm:h-9 sm:w-9';
  return (
    <span className={`flex items-center gap-2 min-w-0 ${className}`}>
      {logoUrl && !broken ? (
        <img
          src={logoUrl}
          alt={brandName}
          width={size === 'sm' ? 24 : 36}
          height={size === 'sm' ? 24 : 36}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          className={`${box} rounded-lg object-contain shrink-0`}
        />
      ) : (
        <span
          className={`${box} rounded-lg bg-gradient-to-tr from-brand-800 to-brand-600 flex items-center justify-center shadow-sm shadow-brand-700/20 shrink-0`}
        >
          <ShoppingBag className={size === 'sm' ? 'w-3.5 h-3.5 text-white' : 'w-4 h-4 sm:w-5 sm:h-5 text-white'} />
        </span>
      )}
      {showName && (
        <span
          className={`font-black tracking-tight text-slate-900 dark:text-white truncate ${
            size === 'sm' ? 'text-xs sm:text-sm uppercase tracking-wide' : 'text-base sm:text-lg'
          }`}
        >
          {brandName}
        </span>
      )}
    </span>
  );
};
