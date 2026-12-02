export const TURNSTILE_SCRIPT_ID = 'cf-turnstile-script';
export const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

export interface TurnstileApi {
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

export interface TurnstileScriptElementLike {
  id: string;
  src: string;
  async: boolean;
  defer: boolean;
  dataset: Record<string, string | undefined>;
  addEventListener: (type: 'load' | 'error', listener: () => void) => void;
  removeEventListener: (type: 'load' | 'error', listener: () => void) => void;
  remove: () => void;
}

export interface TurnstileLoaderDomEnv {
  getTurnstile: () => TurnstileApi | undefined;
  getScriptById: (id: string) => TurnstileScriptElementLike | null;
  createScript: () => TurnstileScriptElementLike;
  appendScript: (script: TurnstileScriptElementLike) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

function getBrowserDomEnv(): TurnstileLoaderDomEnv | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }
  return {
    getTurnstile: () => window.turnstile,
    getScriptById: (id: string) => document.getElementById(id) as HTMLScriptElement | null,
    createScript: () => document.createElement('script') as HTMLScriptElement,
    appendScript: (script: TurnstileScriptElementLike) => {
      document.head.appendChild(script as unknown as HTMLScriptElement);
    },
  };
}

/**
 * Creates a resilient Cloudflare Turnstile script loader that deduplicates
 * concurrent loads, detects and cleans up previously failed or orphaned script
 * elements, and allows safe retries across Login/Register navigation.
 */
export function createTurnstileScriptLoader(customEnv?: TurnstileLoaderDomEnv) {
  let inFlightPromise: Promise<TurnstileApi> | null = null;

  const resolveEnv = (): TurnstileLoaderDomEnv => {
    const env = customEnv ?? getBrowserDomEnv();
    if (!env) {
      throw new Error('Cloudflare security verification requires a browser environment.');
    }
    return env;
  };

  return {
    load(): Promise<TurnstileApi> {
      const env = resolveEnv();
      const existingApi = env.getTurnstile();
      if (existingApi) {
        inFlightPromise = null;
        return Promise.resolve(existingApi);
      }

      const existingScript = env.getScriptById(TURNSTILE_SCRIPT_ID);
      if (inFlightPromise && existingScript && existingScript.dataset.turnstileState === 'loading') {
        return inFlightPromise;
      }

      // Clear any stale, failed, or orphaned script tag before attempting a fresh load
      if (existingScript) {
        existingScript.remove();
      }
      inFlightPromise = null;

      const script = env.createScript();
      script.id = TURNSTILE_SCRIPT_ID;
      script.src = TURNSTILE_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.dataset.turnstileState = 'loading';

      inFlightPromise = new Promise<TurnstileApi>((resolve, reject) => {
        const cleanup = () => {
          script.removeEventListener('load', handleLoad);
          script.removeEventListener('error', handleError);
        };

        const handleLoad = () => {
          cleanup();
          const api = env.getTurnstile();
          if (api) {
            script.dataset.turnstileState = 'loaded';
            inFlightPromise = null;
            resolve(api);
            return;
          }
          script.dataset.turnstileState = 'error';
          script.remove();
          inFlightPromise = null;
          reject(new Error('Cloudflare security verification failed to initialize.'));
        };

        const handleError = () => {
          cleanup();
          script.dataset.turnstileState = 'error';
          script.remove();
          inFlightPromise = null;
          reject(new Error('Unable to load Cloudflare security verification.'));
        };

        script.addEventListener('load', handleLoad);
        script.addEventListener('error', handleError);

        try {
          env.appendScript(script);
        } catch {
          cleanup();
          script.dataset.turnstileState = 'error';
          script.remove();
          inFlightPromise = null;
          reject(new Error('Unable to load Cloudflare security verification.'));
        }
      });

      return inFlightPromise;
    },

    resetForTesting() {
      inFlightPromise = null;
    },
  };
}

const defaultTurnstileLoader = createTurnstileScriptLoader();

export function loadTurnstileScript(): Promise<TurnstileApi> {
  return defaultTurnstileLoader.load();
}
