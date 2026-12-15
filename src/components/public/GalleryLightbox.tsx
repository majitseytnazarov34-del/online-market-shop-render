/**
 * Full-screen gallery viewer for the buyer landing (/promo/:slug, /lp/:slug, catalog product page).
 * Opens only on the buyer's tap; nothing auto-advances. A video starts here only because the buyer
 * pressed it (that tap is the "Play"), so the browser allows sound and nothing plays unexpectedly.
 * Lazy-loaded: the heavy video player code is not part of the landing's first download.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X, Film, Play } from 'lucide-react';
import { ProductVideoPlayer } from './ProductVideoPlayer.tsx';
import type { TranslationDictionary } from '../../i18n/types';
import type { GallerySlide } from '../../lib/productCatalog.ts';

export interface GalleryLightboxProps {
  slides: GallerySlide[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  videoUrl?: string | null;
  posterImage?: string;
  title: string;
  t: TranslationDictionary;
  /** Karakalpak landing texts for the video player */
  translations?: TranslationDictionary;
}

export const GalleryLightbox: React.FC<GalleryLightboxProps> = ({
  slides,
  index,
  onIndexChange,
  onClose,
  videoUrl,
  posterImage,
  title,
  t,
  translations,
}) => {
  const total = slides.length;
  const safeIndex = total > 0 ? ((index % total) + total) % total : 0;
  const slide = slides[safeIndex];
  const touchStartX = useRef<number | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  // A video plays only after the buyer's own play tap: opening the viewer from the video's play
  // button counts; arriving on the video with the arrows / a swipe shows a play button instead.
  const [playIndex, setPlayIndex] = useState<number | null>(() => (slides[safeIndex]?.type === 'video' ? safeIndex : null));

  const go = useCallback(
    (delta: number) => {
      if (total < 2) return;
      onIndexChange((safeIndex + delta + total) % total);
    },
    [safeIndex, total, onIndexChange]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [go, onClose]);

  if (!slide) return null;
  const isVideo = slide.type === 'video';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid="gallery-lightbox"
      className="fixed inset-0 z-[100] bg-black flex flex-col select-none"
      onTouchStart={e => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={e => {
        const start = touchStartX.current;
        touchStartX.current = null;
        if (start === null || isVideo) return;
        const dx = (e.changedTouches[0]?.clientX ?? start) - start;
        if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
      }}
    >
      <div className="flex items-center justify-between gap-3 px-3 py-3 text-white" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}>
        <div className="flex items-center gap-2 min-w-0">
          <span
            data-testid="lightbox-counter"
            className="px-2.5 py-1 rounded-full bg-white/15 text-xs font-bold tabular-nums"
          >
            {safeIndex + 1}/{total}
          </span>
          {isVideo && (
            <span
              data-testid="lightbox-video-label"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-brand-700 text-xs font-bold"
            >
              <Film className="w-3.5 h-3.5" />
              {t.video.productVideoLabel}
            </span>
          )}
        </div>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label={t.common.close}
          data-testid="lightbox-close"
          className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="relative flex-1 min-h-0 flex items-center justify-center px-2 pb-4">
        {isVideo ? (
          <div className="w-full max-w-3xl aspect-square sm:aspect-video max-h-full">
            {playIndex !== safeIndex ? (
              <button
                type="button"
                onClick={() => setPlayIndex(safeIndex)}
                aria-label={t.video.playAria}
                data-testid="lightbox-video-play"
                className="w-full h-full rounded-2xl bg-white/5 flex items-center justify-center cursor-pointer"
              >
                <span className="w-20 h-20 rounded-full bg-brand-700 text-white flex items-center justify-center shadow-2xl">
                  <Play className="w-9 h-9 fill-white ml-1" />
                </span>
              </button>
            ) : (
            <ProductVideoPlayer
              key={`lightbox-video-${safeIndex}`}
              videoUrl={videoUrl}
              title={title}
              posterImage={posterImage}
              inGallery
              autoStart
              preferSound
              translations={translations}
            />
            )}
          </div>
        ) : (
          <img
            key={slide.src}
            src={slide.src}
            alt={`${title} ${safeIndex + 1}`}
            decoding="async"
            referrerPolicy="no-referrer"
            className="max-w-full max-h-full object-contain"
          />
        )}

        {total > 1 && (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label={t.video.prevSlide}
              data-testid="lightbox-prev"
              className="absolute left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label={t.video.nextSlide}
              data-testid="lightbox-next"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default GalleryLightbox;
