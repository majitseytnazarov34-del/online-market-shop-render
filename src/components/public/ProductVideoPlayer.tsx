import React, { useState, useRef, useEffect } from 'react';
import { Play, Film } from 'lucide-react';
import { uz } from '../../i18n/translations/uz.ts';
import {
  ParsedVideo,
  buildYoutubeEmbedUrl,
  parseProductVideoUrl,
  getVideoThumbnailUrl,
} from '../../lib/productCatalog.ts';

export type { ParsedVideo };
export { buildYoutubeEmbedUrl, parseProductVideoUrl, getVideoThumbnailUrl };

interface ProductVideoPlayerProps {
  videoUrl?: string | null;
  title: string;
  posterImage?: string;
  inGallery?: boolean;
  autoStart?: boolean;
  defaultMuted?: boolean;
  onVideoEnded?: () => void;
  onAutoplayBlocked?: () => void;
  onVideoPlay?: () => void;
}

interface YTPlayerInstance {
  mute?: () => void;
  playVideo?: () => void;
  stopVideo?: () => void;
  destroy?: () => void;
  getPlayerState?: () => number;
}

interface YTNamespace {
  Player?: new (
    element: HTMLElement | string,
    options: {
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onError?: (event: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let youtubeApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('YouTube IFrame API requires a browser environment'));
  }

  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }

  if (youtubeApiPromise) {
    return youtubeApiPromise;
  }

  youtubeApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    let settled = false;
    let pollTimer: number | null = null;
    let timeoutTimer: number | null = null;

    const cleanup = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
      if (timeoutTimer !== null) {
        window.clearTimeout(timeoutTimer);
        timeoutTimer = null;
      }
    };

    const resolveIfReady = () => {
      if (settled) return;
      if (window.YT?.Player) {
        settled = true;
        cleanup();
        resolve(window.YT);
      }
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      youtubeApiPromise = null;
      reject(err);
    };

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      try {
        prevReady?.();
      } catch {
        // Ignore errors from any prior global callback
      }
      resolveIfReady();
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src*="youtube.com/iframe_api"]'
    );
    if (existingScript) {
      existingScript.addEventListener('error', () => {
        fail(new Error('Failed to load YouTube IFrame API script'));
      });
    } else {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        fail(new Error('Failed to load YouTube IFrame API script'));
      };
      (document.head || document.body || document.documentElement).appendChild(script);
    }

    pollTimer = window.setInterval(resolveIfReady, 100);
    timeoutTimer = window.setTimeout(() => {
      if (window.YT?.Player) {
        resolveIfReady();
      } else {
        fail(new Error('Timed out waiting for YouTube IFrame API'));
      }
    }, 7000);
  });

  return youtubeApiPromise;
}

export const ProductVideoPlayer: React.FC<ProductVideoPlayerProps> = ({
  videoUrl,
  title,
  posterImage,
  inGallery = false,
  autoStart = false,
  defaultMuted = false,
  onVideoEnded,
  onAutoplayBlocked,
  onVideoPlay,
}) => {
  const t = uz;
  const reactId = React.useId();
  const iframeDomId = `yt-player-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [isPlaying, setIsPlaying] = useState(Boolean(autoStart));
  const [thumbError, setThumbError] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const attachedIframeRef = useRef<HTMLIFrameElement | null>(null);
  const ytSessionActiveRef = useRef(false);

  const onVideoEndedRef = useRef(onVideoEnded);
  const onAutoplayBlockedRef = useRef(onAutoplayBlocked);
  const onVideoPlayRef = useRef(onVideoPlay);

  useEffect(() => {
    onVideoEndedRef.current = onVideoEnded;
  }, [onVideoEnded]);

  useEffect(() => {
    onAutoplayBlockedRef.current = onAutoplayBlocked;
  }, [onAutoplayBlocked]);

  useEffect(() => {
    onVideoPlayRef.current = onVideoPlay;
  }, [onVideoPlay]);

  const parsed = parseProductVideoUrl(videoUrl);
  const shouldMute = Boolean(defaultMuted || (inGallery && autoStart));
  const youtubeVideoId = parsed?.type === 'youtube' ? parsed.videoId : '';

  useEffect(() => {
    let cancelled = false;
    setIsPlaying(Boolean(autoStart));
    setThumbError(false);

    if (autoStart && parsed?.type === 'direct') {
      const el = videoRef.current;
      if (el) {
        if (shouldMute) {
          el.muted = true;
          el.defaultMuted = true;
        }
        try {
          el.currentTime = 0;
        } catch {
          // Ignore seek errors before metadata loads
        }
        const playPromise = el.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            if (!cancelled) {
              setIsPlaying(false);
              onAutoplayBlockedRef.current?.();
            }
          });
        }
      }
    }

    return () => {
      cancelled = true;
    };
  }, [videoUrl, autoStart, parsed?.type, shouldMute]);

  // Official YouTube IFrame Player API (YT.Player) + postMessage backup for autoplay & true completion
  useEffect(() => {
    if (!isPlaying || !youtubeVideoId) return;

    const iframeEl = iframeRef.current;
    if (!iframeEl) return;

    iframeEl.setAttribute('playsinline', '1');
    ytSessionActiveRef.current = true;

    let endedFired = false;
    let hasStartedPlayback = false;
    let watchdogTimer: number | null = null;

    const clearWatchdog = () => {
      if (watchdogTimer !== null) {
        window.clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
    };

    const triggerEnded = () => {
      if (endedFired || !ytSessionActiveRef.current) return;
      endedFired = true;
      clearWatchdog();
      onVideoEndedRef.current?.();
    };

    const triggerFallback = () => {
      if (!ytSessionActiveRef.current) return;
      clearWatchdog();
      onAutoplayBlockedRef.current?.();
    };

    if (autoStart) {
      watchdogTimer = window.setTimeout(() => {
        if (!hasStartedPlayback && ytSessionActiveRef.current) {
          triggerFallback();
        }
      }, 5000);
    }

    const handleMessage = (event: MessageEvent) => {
      if (!event.origin.includes('youtube.com') && !event.origin.includes('youtube-nocookie.com')) {
        return;
      }
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        const state =
          data?.event === 'onStateChange'
            ? data?.info
            : data?.event === 'infoDelivery'
            ? data?.info?.playerState
            : undefined;
        if (state === 1 || state === 3) {
          hasStartedPlayback = true;
          clearWatchdog();
          onVideoPlayRef.current?.();
        } else if (state === 0) {
          triggerEnded();
        }
      } catch {
        // Ignore non-JSON postMessage events
      }
    };

    window.addEventListener('message', handleMessage);

    loadYouTubeIframeApi()
      .then((YT) => {
        if (!ytSessionActiveRef.current || !YT?.Player) return;
        const currentIframe = iframeRef.current;
        if (!currentIframe) return;

        // Guard against StrictMode double-mount re-wrapping the exact same iframe DOM element
        if (attachedIframeRef.current === currentIframe && ytPlayerRef.current) {
          ytPlayerRef.current.mute?.();
          ytPlayerRef.current.playVideo?.();
          const state = ytPlayerRef.current.getPlayerState?.();
          if (state === 1 || state === 3) {
            hasStartedPlayback = true;
            clearWatchdog();
            onVideoPlayRef.current?.();
          }
          return;
        }

        attachedIframeRef.current = currentIframe;
        ytPlayerRef.current = new YT.Player(currentIframe, {
          events: {
            onReady: (event) => {
              if (!ytSessionActiveRef.current) return;
              event.target.mute?.();
              event.target.playVideo?.();

              const state = event.target.getPlayerState?.();
              if (state === 1 || state === 3) {
                hasStartedPlayback = true;
                clearWatchdog();
                onVideoPlayRef.current?.();
              } else if (state === 0) {
                triggerEnded();
              }
            },
            onStateChange: (event) => {
              if (!ytSessionActiveRef.current) return;
              if (event.data === 1 || event.data === 3) {
                hasStartedPlayback = true;
                clearWatchdog();
                onVideoPlayRef.current?.();
              } else if (event.data === 0) {
                triggerEnded();
              }
            },
            onError: () => {
              triggerFallback();
            },
          },
        });
      })
      .catch(() => {
        triggerFallback();
      });

    return () => {
      ytSessionActiveRef.current = false;
      clearWatchdog();
      window.removeEventListener('message', handleMessage);
    };
  }, [isPlaying, youtubeVideoId, autoStart]);

  if (!parsed) return null;

  const handleStartDirectVideo = () => {
    setIsPlaying(true);
    onVideoPlayRef.current?.();
    setTimeout(() => {
      const el = videoRef.current;
      if (!el) return;
      el.play().catch(() => {
        setIsPlaying(false);
        onAutoplayBlockedRef.current?.();
      });
    }, 0);
  };

  const handleStartYoutubeVideo = () => {
    setIsPlaying(true);
    onVideoPlayRef.current?.();
  };

  const playerStage =
    parsed.type === 'youtube' ? (
      <div
        className={`relative w-full bg-[#1C1D20] overflow-hidden ${
          inGallery
            ? 'h-full'
            : parsed.isShorts
            ? 'aspect-[9/16] max-h-[460px] mx-auto'
            : 'aspect-video'
        }`}
      >
        {isPlaying ? (
          <iframe
            key={parsed.videoId}
            id={iframeDomId}
            ref={iframeRef}
            src={buildYoutubeEmbedUrl(parsed.videoId)}
            title={`${title} video`}
            className="w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            onLoad={() => {
              try {
                iframeRef.current?.contentWindow?.postMessage(
                  JSON.stringify({ event: 'listening', id: parsed.videoId }),
                  '*'
                );
              } catch {
                // Ignore cross-origin postMessage restrictions
              }
            }}
          />
        ) : (
          <button
            type="button"
            onClick={handleStartYoutubeVideo}
            aria-label={t.video.playAria}
            className="relative w-full h-full group flex items-center justify-center cursor-pointer focus:outline-none"
          >
            {!thumbError ? (
              <img
                src={`https://i.ytimg.com/vi/${parsed.videoId}/hqdefault.jpg`}
                alt={`${title} ${t.video.coverAltSuffix}`}
                onError={() => setThumbError(true)}
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
            ) : posterImage ? (
              <img
                src={posterImage}
                alt={title}
                className="w-full h-full object-cover opacity-70"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#26282C] via-[#1C1D20] to-black" />
            )}

            <div className="absolute inset-0 bg-black/40 group-hover:bg-black/30 transition-colors flex flex-col items-center justify-center gap-2.5 p-4">
              <div className="w-16 h-16 rounded-full bg-amber-500 group-hover:bg-amber-400 text-black flex items-center justify-center shadow-2xl shadow-amber-500/40 transition-transform duration-200 group-hover:scale-110">
                <Play className="w-7 h-7 fill-black ml-1" />
              </div>
              <span className="px-3 py-1 rounded-full bg-black/75 backdrop-blur-md border border-zinc-700/80 text-[11px] font-bold text-white">
                {t.video.watchVideo}
              </span>
            </div>
          </button>
        )}
      </div>
    ) : (
      <div
        className={`relative w-full bg-[#1C1D20] overflow-hidden ${
          inGallery ? 'h-full' : 'aspect-video'
        }`}
      >
        <video
          ref={videoRef}
          src={parsed.src}
          poster={posterImage || undefined}
          controls
          autoPlay={Boolean(autoStart)}
          muted={shouldMute}
          playsInline
          preload="metadata"
          onPlay={() => {
            setIsPlaying(true);
            onVideoPlayRef.current?.();
          }}
          onEnded={() => {
            setIsPlaying(false);
            onVideoEndedRef.current?.();
          }}
          onError={() => {
            setIsPlaying(false);
            onAutoplayBlockedRef.current?.();
          }}
          className="w-full h-full object-contain bg-[#18191C]"
        />

        {!isPlaying && (
          <button
            type="button"
            onClick={handleStartDirectVideo}
            aria-label={t.video.playAria}
            className="absolute inset-0 bg-black/40 hover:bg-black/30 transition-colors flex flex-col items-center justify-center gap-2.5 cursor-pointer group focus:outline-none"
          >
            <div className="w-16 h-16 rounded-full bg-amber-500 group-hover:bg-amber-400 text-black flex items-center justify-center shadow-2xl shadow-amber-500/40 transition-transform duration-200 group-hover:scale-110">
              <Play className="w-7 h-7 fill-black ml-1" />
            </div>
            <span className="px-3 py-1 rounded-full bg-black/75 backdrop-blur-md border border-zinc-700/80 text-[11px] font-bold text-white">
              {t.video.watchVideo}
            </span>
          </button>
        )}
      </div>
    );

  if (inGallery) {
    return (
      <div aria-label={t.video.sectionTitle} className="w-full h-full">
        {playerStage}
      </div>
    );
  }

  return (
    <section
      aria-label={t.video.sectionTitle}
      className="mt-4 rounded-2xl sm:rounded-3xl overflow-hidden bg-white dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] shadow-md dark:shadow-xl"
    >
      <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-[#32343d] bg-slate-50 dark:bg-[#1c1c20] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Film className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span className="text-xs font-bold text-slate-900 dark:text-[#F4F4F6] uppercase tracking-wider truncate">
            {t.video.sectionTitle}
          </span>
        </div>
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30 shrink-0">
          VIDEO
        </span>
      </div>
      {playerStage}
    </section>
  );
};
