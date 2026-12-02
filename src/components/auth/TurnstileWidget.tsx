import React, { useEffect, useRef, useState } from 'react';
import { loadTurnstileScript } from './turnstileScriptLoader.js';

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
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(() =>
    typeof window !== 'undefined' && window.turnstile ? 'ready' : 'loading'
  );
  const [widgetError, setWidgetError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  // Load Cloudflare Turnstile script safely, deduplicate in-flight loads, and render explicitly
  useEffect(() => {
    if (!siteKey) return;

    let cancelled = false;
    setWidgetError(null);
    setStatus(typeof window !== 'undefined' && window.turnstile ? 'ready' : 'loading');

    loadTurnstileScript()
      .then(turnstileApi => {
        if (cancelled || !containerRef.current) {
          return;
        }

        if (widgetIdRef.current) {
          try {
            turnstileApi.remove(widgetIdRef.current);
          } catch {
            // Ignore cleanup errors if the widget container was already detached
          }
          widgetIdRef.current = null;
        }

        const widgetId = turnstileApi.render(containerRef.current, {
          sitekey: siteKey,
          action,
          theme: 'light',
          callback: (token: string) => {
            if (cancelled) return;
            setWidgetError(null);
            setStatus('ready');
            onTokenChangeRef.current(token);
          },
          'expired-callback': () => {
            if (cancelled) return;
            onTokenChangeRef.current('');
          },
          'error-callback': () => {
            if (cancelled) return;
            onTokenChangeRef.current('');
            setWidgetError('Verification challenge failed. Please retry.');
          },
        });
        widgetIdRef.current = widgetId;
        setStatus('ready');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        onTokenChangeRef.current('');
        setStatus('error');
        setWidgetError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load Cloudflare security verification.'
        );
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && typeof window !== 'undefined' && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore cleanup errors on unmount
        }
        widgetIdRef.current = null;
      }
      onTokenChangeRef.current('');
    };
  }, [siteKey, action, loadAttempt]);

  // Reset single-use token after a failed submit attempt
  useEffect(() => {
    if (resetSignal > 0 && widgetIdRef.current && typeof window !== 'undefined' && window.turnstile) {
      onTokenChangeRef.current('');
      window.turnstile.reset(widgetIdRef.current);
    }
  }, [resetSignal]);

  const handleRetry = () => {
    if (widgetIdRef.current && typeof window !== 'undefined' && window.turnstile) {
      try {
        window.turnstile.remove(widgetIdRef.current);
      } catch {
        // Ignore cleanup errors on retry
      }
      widgetIdRef.current = null;
    }
    onTokenChangeRef.current('');
    setWidgetError(null);
    setStatus('loading');
    setLoadAttempt(n => n + 1);
  };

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
      {status === 'loading' && !widgetError && (
        <p className="text-[11px] text-slate-500">Loading security verification...</p>
      )}
      {widgetError && <p className="text-[11px] text-rose-600 text-center">{widgetError}</p>}
      {status === 'error' && (
        <button
          id={id ? `${id}-retry` : 'turnstile-retry'}
          type="button"
          onClick={handleRetry}
          className="text-[11px] font-semibold text-blue-700 hover:text-blue-800 underline underline-offset-2"
        >
          Retry verification
        </button>
      )}
    </div>
  );
};
