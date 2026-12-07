import React, { useEffect, useRef, useState } from 'react';
import { ADMOB_CONFIG } from '../config/admob';

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
    __STREAMPURE_ADMOB__?: typeof ADMOB_CONFIG;
    AndroidAdMob?: {
      showBanner?: (appId: string, unitId: string, placement: string) => void;
    };
  }
}

interface AdBannerProps {
  placement: 'feed' | 'watch';
}

export const AdBanner: React.FC<AdBannerProps> = ({ placement }) => {
  const insRef = useRef<HTMLModElement | null>(null);
  const pushedRef = useRef(false);
  const [adStatus, setAdStatus] = useState<'pending' | 'filled' | 'unfilled'>('pending');

  useEffect(() => {
    window.__STREAMPURE_ADMOB__ = ADMOB_CONFIG;

    // Notify native Android WebView / APK bridge when wrapped with Google Mobile Ads SDK
    try {
      window.AndroidAdMob?.showBanner?.(
        ADMOB_CONFIG.appId,
        ADMOB_CONFIG.bannerUnitId,
        placement,
      );
    } catch {
      // Ignore bridge errors in standard web browsers
    }

    const insEl = insRef.current;
    if (!insEl) return;

    const syncStatus = () => {
      const status = insEl.getAttribute('data-ad-status');
      if (status === 'filled') {
        setAdStatus('filled');
      } else if (status === 'unfilled') {
        setAdStatus('unfilled');
      }
    };

    const observer = new MutationObserver(syncStatus);
    observer.observe(insEl, { attributes: true, attributeFilter: ['data-ad-status'] });
    syncStatus();

    if (!pushedRef.current) {
      pushedRef.current = true;
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {
        setAdStatus('unfilled');
      }
    }

    const fallbackTimer = window.setTimeout(() => {
      if (insEl.getAttribute('data-ad-status') !== 'filled') {
        setAdStatus('unfilled');
      }
    }, 2500);

    return () => {
      observer.disconnect();
      window.clearTimeout(fallbackTimer);
    };
  }, [placement]);

  const isVisible = adStatus === 'filled';

  return (
    <aside
      aria-label="Sponsored banner"
      aria-hidden={!isVisible}
      data-testid={`admob-banner-${placement}`}
      data-admob-app-id={ADMOB_CONFIG.appId}
      data-admob-unit-id={ADMOB_CONFIG.bannerUnitId}
      data-ad-status={adStatus}
      className={
        isVisible
          ? 'my-3 overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50/90 px-3 py-2 dark:border-[#262626] dark:bg-[#161616]'
          : 'pointer-events-none m-0 h-0 w-full overflow-hidden border-0 p-0 opacity-0'
      }
    >
      {isVisible && (
        <div className="mb-1 flex items-center justify-between text-[10px] font-medium tracking-wide uppercase text-neutral-400 dark:text-neutral-500">
          <span>Sponsored</span>
          <span className="font-mono text-[10px] opacity-75">Ad</span>
        </div>
      )}

      <div className="flex h-[60px] w-full items-center justify-center overflow-hidden">
        <ins
          ref={insRef}
          className="adsbygoogle block w-full"
          style={{ display: 'block', width: '100%', height: '60px' }}
          data-ad-client={ADMOB_CONFIG.publisherId}
          data-ad-slot={ADMOB_CONFIG.bannerSlotId}
        />
      </div>
    </aside>
  );
};
