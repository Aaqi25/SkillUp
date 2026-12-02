import React, { useEffect, useRef, useState } from 'react';

const TURNSTILE_SCRIPT_ID = 'cf-turnstile-script';
const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface TurnstileApi {
  render: (
    container: HTMLElement | string,
    options: {
      sitekey: string;
      action?: string;
      callback?: (token: string) => void;
      'expired-callback'?: () => void;
      'error-callback'?: () => void;
      theme?: 'light' | 'dark' | 'auto';
    }
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

interface TurnstileWidgetProps {
  id?: string;
  action: 'login' | 'register';
  onTokenChange: (token: string) => void;
  resetSignal?: number;
}

export const TurnstileWidget: React.FC<TurnstileWidgetProps> = ({
  id,
  action,
  onTokenChange,
  resetSignal = 0,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);
  onTokenChangeRef.current = onTokenChange;

  const siteKey = ((import.meta as any).env?.VITE_TURNSTILE_SITE_KEY || '').trim();
  const [scriptReady, setScriptReady] = useState<boolean>(() => Boolean(typeof window !== 'undefined' && window.turnstile));
  const [widgetError, setWidgetError] = useState<string | null>(null);

  // Load official Cloudflare Turnstile explicit-render script safely
  useEffect(() => {
    if (!siteKey) return;
    if (window.turnstile) {
      setScriptReady(true);
      return;
    }

    let script = document.getElementById(TURNSTILE_SCRIPT_ID) as HTMLScriptElement | null;
    const handleLoad = () => setScriptReady(true);
    const handleError = () => setWidgetError('Unable to load Cloudflare security verification.');

    if (!script) {
      script = document.createElement('script');
      script.id = TURNSTILE_SCRIPT_ID;
      script.src = TURNSTILE_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    script.addEventListener('load', handleLoad);
    script.addEventListener('error', handleError);

    return () => {
      script?.removeEventListener('load', handleLoad);
      script?.removeEventListener('error', handleError);
    };
  }, [siteKey]);

  // Explicitly render & clean up Turnstile widget instance
  useEffect(() => {
    if (!siteKey || !scriptReady || !containerRef.current || !window.turnstile) {
      return;
    }

    if (widgetIdRef.current) {
      window.turnstile.remove(widgetIdRef.current);
      widgetIdRef.current = null;
    }

    setWidgetError(null);
    const widgetId = window.turnstile.render(containerRef.current, {
      sitekey: siteKey,
      action,
      theme: 'light',
      callback: (token: string) => {
        setWidgetError(null);
        onTokenChangeRef.current(token);
      },
      'expired-callback': () => {
        onTokenChangeRef.current('');
      },
      'error-callback': () => {
        onTokenChangeRef.current('');
        setWidgetError('Verification challenge failed. Please retry.');
      },
    });
    widgetIdRef.current = widgetId;

    return () => {
      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
      onTokenChangeRef.current('');
    };
  }, [siteKey, scriptReady, action]);

  // Reset single-use token after a failed submit attempt
  useEffect(() => {
    if (resetSignal > 0 && widgetIdRef.current && window.turnstile) {
      onTokenChangeRef.current('');
      window.turnstile.reset(widgetIdRef.current);
    }
  }, [resetSignal]);

  if (!siteKey) {
    return (
      <div className="p-2.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] text-center">
        Security verification is not configured (<code>VITE_TURNSTILE_SITE_KEY</code> missing).
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-1.5 my-2">
      <div id={id} ref={containerRef} />
      {widgetError && <p className="text-[11px] text-rose-600">{widgetError}</p>}
    </div>
  );
};
