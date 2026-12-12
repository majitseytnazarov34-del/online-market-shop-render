import React, { useState, useRef, useEffect } from 'react';
import { Play, Film, VolumeX } from 'lucide-react';
import { uz } from '../../i18n/translations/uz.ts';
import type { TranslationDictionary } from '../../i18n/types';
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
  /**
   * Gallery mode: try to play WITH sound when the visitor has already interacted
   * with the page (tap/click/key). If the browser still blocks audible autoplay,
   * the video keeps playing muted and an "Ovozni yoqish" button is shown.
   */
  preferSound?: boolean;
  onVideoEnded?: () => void;
  onAutoplayBlocked?: () => void;
  onVideoPlay?: () => void;
  /** Explicit texts (Karakalpak owner-stream landing); default Uzbek */
  translations?: TranslationDictionary;
}

interface YTPlayerInstance {
  mute?: () => void;
  unMute?: () => void;
  isMuted?: () => boolean;
  setVolume?: (volume: number) => void;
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

/* ------------------------------------------------------------------
 * Page-level user interaction tracking.
 * Browsers (iOS Safari, Android Chrome) only allow audible playback after
 * the visitor has interacted with the page. We remember any earlier
 * tap/click/key press (gallery thumbnail, button, etc.) so that when the
 * gallery reaches the video slide we can try to start it with sound.
 * ------------------------------------------------------------------ */
let pageHasUserInteraction = false;

if (typeof window !== 'undefined') {
  const markInteraction = () => {
    pageHasUserInteraction = true;
  };
  for (const evt of ['pointerdown', 'touchend', 'click', 'keydown']) {
    window.addEventListener(evt, markInteraction, { capture: true, passive: true });
  }
}

function hasUserInteractedWithPage(): boolean {
  if (pageHasUserInteraction) return true;
  try {
    const activation = (navigator as Navigator & { userActivation?: { hasBeenActive?: boolean } }).userActivation;
    return Boolean(activation?.hasBeenActive);
  } catch {
    return false;
  }
}

const YT_PLAYING = 1;
const YT_BUFFERING = 3;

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
  preferSound = false,
  onVideoEnded,
  onAutoplayBlocked,
  onVideoPlay,
  translations,
}) => {
  const t = translations ?? uz;
  const reactId = React.useId();
  const iframeDomId = `yt-player-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [isPlaying, setIsPlaying] = useState(Boolean(autoStart));
  const [thumbError, setThumbError] = useState(false);
  // True while the video is playing muted only because the browser blocked sound
  const [needsSoundTap, setNeedsSoundTap] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const attachedIframeRef = useRef<HTMLIFrameElement | null>(null);
  const ytSessionActiveRef = useRef(false);
  const preferSoundRef = useRef(preferSound);
  // HTML5 <video>: true while the video is muted by OUR code (autoplay), not by the visitor's own choice
  const autoMutedRef = useRef(false);
  // HTML5 <video>: last time the visitor pressed/tapped on the video element or our overlay
  const lastVideoGestureAtRef = useRef(0);
  const mutedAtPointerDownRef = useRef(false);

  useEffect(() => {
    preferSoundRef.current = preferSound;
  }, [preferSound]);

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
  // Initial muted attribute: muted autoplay is the only start that every mobile browser allows.
  // Sound is switched on imperatively afterwards when allowed (see startDirectPlayback / startYoutubeAudio).
  const shouldMute = Boolean(defaultMuted || (inGallery && autoStart));
  const youtubeVideoId = parsed?.type === 'youtube' ? parsed.videoId : '';

  useEffect(() => {
    let cancelled = false;
    setIsPlaying(Boolean(autoStart));
    setThumbError(false);

    setNeedsSoundTap(false);

    const el = parsed?.type === 'direct' ? videoRef.current : null;
    let onCanPlay: (() => void) | null = null;

    if (el) {
      el.playsInline = true;
      el.setAttribute('playsinline', '');
      el.setAttribute('webkit-playsinline', '');
    }

    if (el && autoStart) {
      // 1) ALWAYS start muted + inline: the only autoplay every phone/desktop browser allows.
      const startMuted = () => {
        autoMutedRef.current = true;
        el.muted = true;
        el.defaultMuted = true;
        el.setAttribute('muted', '');
        return el.play() ?? Promise.resolve();
      };

      // 2) After it is running: if the visitor already interacted with the page, try to turn sound on.
      //    Chrome / iOS Safari pause the element when audible playback is not allowed -> fall back to muted.
      const tryEnableSound = () => {
        if (cancelled || !preferSoundRef.current) return;
        if (!hasUserInteractedWithPage()) {
          setNeedsSoundTap(true);
          return;
        }
        el.volume = 1;
        el.muted = false;
        window.setTimeout(() => {
          if (cancelled) return;
          if (el.paused || el.muted) {
            startMuted().catch(() => {});
            setNeedsSoundTap(true);
          } else {
            autoMutedRef.current = false;
            setNeedsSoundTap(false);
          }
        }, 300);
      };

      let retried = false;
      const attempt = () => {
        startMuted()
          .then(() => {
            if (!cancelled) tryEnableSound();
          })
          .catch((err: unknown) => {
            if (cancelled) return;
            const name = (err as { name?: string } | null)?.name;
            // AbortError / not-enough-data: retry once when the browser can actually play
            if (!retried && name !== 'NotAllowedError') {
              retried = true;
              if (el.readyState >= 3) {
                attempt();
              } else {
                onCanPlay = () => {
                  if (!cancelled) attempt();
                };
                el.addEventListener('canplay', onCanPlay, { once: true });
              }
              return;
            }
            // Truly blocked (e.g. iOS Low Power Mode): show the Play overlay
            setIsPlaying(false);
            onAutoplayBlockedRef.current?.();
          });
      };

      try {
        el.currentTime = 0;
      } catch {
        // Ignore seek errors before metadata loads
      }
      attempt();
    }

    return () => {
      cancelled = true;
      if (el) {
        if (onCanPlay) el.removeEventListener('canplay', onCanPlay);
        // Leaving the video slide (switching to an image): stop playback
        try {
          el.pause();
        } catch {
          // Ignore
        }
      }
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

    let soundCheckTimer: number | null = null;

    // Start YouTube playback: with sound if the visitor already interacted, otherwise muted.
    // If the unmuted start gets blocked (player stays muted or pauses), fall back to muted + sound button.
    const startYoutubeAudio = (player: YTPlayerInstance) => {
      const wantSound = preferSoundRef.current && hasUserInteractedWithPage();
      if (!wantSound) {
        player.mute?.();
        player.playVideo?.();
        if (preferSoundRef.current) setNeedsSoundTap(true);
        return;
      }

      player.unMute?.();
      player.setVolume?.(100);
      player.playVideo?.();

      if (soundCheckTimer !== null) window.clearTimeout(soundCheckTimer);
      soundCheckTimer = window.setTimeout(() => {
        soundCheckTimer = null;
        if (!ytSessionActiveRef.current) return;
        const state = player.getPlayerState?.();
        const stillMuted = player.isMuted?.() === true;
        const isRunning = state === YT_PLAYING || state === YT_BUFFERING;
        if (!isRunning || stillMuted) {
          player.mute?.();
          player.playVideo?.();
          setNeedsSoundTap(true);
        } else {
          setNeedsSoundTap(false);
        }
      }, 900);
    };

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
          startYoutubeAudio(ytPlayerRef.current);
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
              startYoutubeAudio(event.target);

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
      if (soundCheckTimer !== null) window.clearTimeout(soundCheckTimer);
      window.removeEventListener('message', handleMessage);
    };
  }, [isPlaying, youtubeVideoId, autoStart]);

  if (!parsed) return null;

  // Visitor explicitly wants sound for the HTML5 video (called inside a user gesture or right after one)
  const unmuteDirectVideoByUser = (el: HTMLVideoElement) => {
    autoMutedRef.current = false;
    el.defaultMuted = false;
    el.removeAttribute('muted');
    el.muted = false;
    el.volume = 1;
    setNeedsSoundTap(false);

    const fallbackToMuted = () => {
      autoMutedRef.current = true;
      el.muted = true;
      el.play()
        .then(() => setNeedsSoundTap(true))
        .catch(() => {
          setIsPlaying(false);
          onAutoplayBlockedRef.current?.();
        });
    };

    if (el.paused) {
      el.play().catch(fallbackToMuted);
    }
    // Some browsers pause right after (policy or click-to-pause toggle): resume with sound once more
    window.setTimeout(() => {
      if (el.paused && !el.ended && !el.muted) {
        el.play().catch(fallbackToMuted);
      }
    }, 300);
  };

  const handleDirectVideoTapEnd = (el: HTMLVideoElement) => {
    if (mutedAtPointerDownRef.current && autoMutedRef.current) {
      mutedAtPointerDownRef.current = false;
      lastVideoGestureAtRef.current = Date.now();
      unmuteDirectVideoByUser(el);
    }
  };

  const handleStartDirectVideo = () => {
    lastVideoGestureAtRef.current = Date.now();
    pageHasUserInteraction = true;
    setIsPlaying(true);
    onVideoPlayRef.current?.();
    const el = videoRef.current;
    if (!el) return;
    // Synchronous play() inside the tap — required by iOS Safari; starts WITH sound
    unmuteDirectVideoByUser(el);
  };

  const handleStartYoutubeVideo = () => {
    setIsPlaying(true);
    onVideoPlayRef.current?.();
  };

  // Direct user gesture: browsers allow unmuting + playing inside this handler (iOS Safari included)
  const handleEnableSound = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    pageHasUserInteraction = true;

    if (parsed.type === 'direct') {
      const el = videoRef.current;
      if (!el) return;
      lastVideoGestureAtRef.current = Date.now();
      unmuteDirectVideoByUser(el);
      return;
    }

    const player = ytPlayerRef.current;
    if (player) {
      player.unMute?.();
      player.setVolume?.(100);
      player.playVideo?.();
      setNeedsSoundTap(false);
      window.setTimeout(() => {
        if (player.isMuted?.() === true) setNeedsSoundTap(true);
      }, 800);
    } else {
      // Player API not ready yet: postMessage fallback
      try {
        const win = iframeRef.current?.contentWindow;
        win?.postMessage(JSON.stringify({ event: 'command', func: 'unMute', args: [] }), '*');
        win?.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: [] }), '*');
        setNeedsSoundTap(false);
      } catch {
        // Ignore cross-origin errors
      }
    }
  };

  const soundButton =
    needsSoundTap && isPlaying ? (
      <button
        type="button"
        onClick={handleEnableSound}
        aria-label={t.video.unmute}
        className="absolute left-2.5 bottom-2.5 z-20 flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-full bg-black/80 backdrop-blur-md border border-white/20 text-white text-xs font-bold shadow-xl active:scale-95 transition cursor-pointer animate-pulse"
      >
        <VolumeX className="w-4 h-4 shrink-0" />
        <span>{t.video.unmute}</span>
      </button>
    ) : null;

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
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture; web-share"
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
                width={480}
                height={360}
                loading="lazy"
                decoding="async"
                onError={() => setThumbError(true)}
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
            ) : posterImage ? (
              <img
                src={posterImage}
                alt={title}
                width={800}
                height={800}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover opacity-70"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#26282C] via-[#1C1D20] to-black" />
            )}

            <div className="absolute inset-0 bg-black/40 group-hover:bg-black/30 transition-colors flex flex-col items-center justify-center gap-2.5 p-4">
              <div className="w-16 h-16 rounded-full bg-brand-700 group-hover:bg-brand-600 text-white flex items-center justify-center shadow-2xl shadow-brand-700/40 transition-transform duration-200 group-hover:scale-110">
                <Play className="w-7 h-7 fill-black ml-1" />
              </div>
              <span className="px-3 py-1 rounded-full bg-black/75 backdrop-blur-md border border-zinc-700/80 text-[11px] font-bold text-white">
                {t.video.watchVideo}
              </span>
            </div>
          </button>
        )}
        {soundButton}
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
          preload={autoStart ? "auto" : "none"}
          onPointerDown={(e) => {
            lastVideoGestureAtRef.current = Date.now();
            mutedAtPointerDownRef.current = e.currentTarget.muted;
            pageHasUserInteraction = true;
          }}
          onKeyDown={(e) => {
            lastVideoGestureAtRef.current = Date.now();
            mutedAtPointerDownRef.current = e.currentTarget.muted;
          }}
          // First tap on an auto-muted video = "turn the sound on" (and keep playing).
          // Native video controls swallow `click` on touch devices, so pointerup/touchend
          // (both count as user gestures) are used; the flag reset prevents double handling.
          onPointerUp={(e) => handleDirectVideoTapEnd(e.currentTarget)}
          onTouchEnd={(e) => handleDirectVideoTapEnd(e.currentTarget)}
          onClick={(e) => handleDirectVideoTapEnd(e.currentTarget)}
          onPlay={(e) => {
            setIsPlaying(true);
            onVideoPlayRef.current?.();
            // Visitor pressed Play (native controls / tap) on a video we muted -> start WITH sound
            const el = e.currentTarget;
            const userInitiated = Date.now() - lastVideoGestureAtRef.current < 1500;
            if (userInitiated && el.muted && autoMutedRef.current) {
              unmuteDirectVideoByUser(el);
            }
          }}
          onVolumeChange={(e) => {
            // Visitor unmuted via native controls -> hide our sound button
            if (!e.currentTarget.muted && e.currentTarget.volume > 0) setNeedsSoundTap(false);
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
            <div className="w-16 h-16 rounded-full bg-brand-700 group-hover:bg-brand-600 text-white flex items-center justify-center shadow-2xl shadow-brand-700/40 transition-transform duration-200 group-hover:scale-110">
              <Play className="w-7 h-7 fill-black ml-1" />
            </div>
            <span className="px-3 py-1 rounded-full bg-black/75 backdrop-blur-md border border-zinc-700/80 text-[11px] font-bold text-white">
              {t.video.watchVideo}
            </span>
          </button>
        )}
        {soundButton}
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
          <Film className="w-4 h-4 text-brand-700 dark:text-brand-400 shrink-0" />
          <span className="text-xs font-bold text-slate-900 dark:text-[#F4F4F6] uppercase tracking-wider truncate">
            {t.video.sectionTitle}
          </span>
        </div>
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-brand-50 dark:bg-brand-500/15 text-brand-700 dark:text-brand-400 border border-brand-200 dark:border-brand-500/30 shrink-0">
          VIDEO
        </span>
      </div>
      {playerStage}
    </section>
  );
};
