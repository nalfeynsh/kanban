import { Capacitor } from '@capacitor/core';
import { APP_BASE_URL, FORCED_NATIVE, HAS_CAPACITOR } from './appConfig';
import { handleMobileBack } from './mobileBack';

export const isNativeApp = () => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

export const nativePlatform = () => {
  try {
    return Capacitor.isNativePlatform() ? Capacitor.getPlatform() : FORCED_NATIVE ? 'android' : 'web';
  } catch {
    return FORCED_NATIVE ? 'android' : 'web';
  }
};

/** Тема системного статус-бара под светлую/тёмную тему приложения. */
export async function applyNativeTheme(theme) {
  if (!HAS_CAPACITOR) return;
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    const dark = theme === 'dark';
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light });
    if (nativePlatform() === 'android') {
      await StatusBar.setBackgroundColor({ color: dark ? '#0b1020' : '#f6f7ff' });
    }
  } catch {
    // Статус-бар — украшение: без него приложение продолжает работать.
  }
}

export async function hideSplash() {
  if (!HAS_CAPACITOR) return;
  try {
    const { SplashScreen } = await import('@capacitor/splash-screen');
    await SplashScreen.hide();
  } catch {
    // ignore
  }
}

export async function tapHaptic(style = 'light') {
  if (!HAS_CAPACITOR) return;
  try {
    const { Haptics, ImpactStyle } = await import('@capacitor/haptics');
    const map = {
      light: ImpactStyle.Light,
      medium: ImpactStyle.Medium,
      heavy: ImpactStyle.Heavy,
    };
    await Haptics.impact({ style: map[style] || ImpactStyle.Light });
  } catch {
    // ignore
  }
}

/**
 * Нативная оболочка: статус-бар, «Назад», клавиатура, внешние ссылки,
 * состояния сети и ссылки, открытые из других приложений.
 * Возвращает функцию очистки — на web она пустая.
 */
export async function initNativeChrome() {
  if (!HAS_CAPACITOR) return () => {};

  const cleanups = [];

  // Аварийное скрытие splash: даже если Supabase не ответил, приложение
  // не должно остаться на заставке навсегда.
  const splashTimer = window.setTimeout(() => hideSplash(), 8000);
  cleanups.push(() => window.clearTimeout(splashTimer));

  try {
    const [{ App }, { Keyboard }] = await Promise.all([
      import('@capacitor/app'),
      import('@capacitor/keyboard'),
    ]);

    await Keyboard.setResizeMode({ mode: 'body' }).catch(() => {});
    await Keyboard.setScroll({ isDisabled: false }).catch(() => {});

    const backListener = await App.addListener('backButton', async () => {
      if (handleMobileBack()) return;
      try {
        await App.exitApp();
      } catch {
        // ignore
      }
    });
    cleanups.push(() => backListener.remove());

    const urlListener = await App.addListener('appUrlOpen', async ({ url }) => {
      try {
        const parsed = new URL(url);
        // Ссылки на встречу/гостевой вход из письма или мессенджера
        if (parsed.pathname.startsWith('/meet/') || parsed.pathname.startsWith('/g/')) {
          window.location.assign(parsed.pathname + parsed.search);
        }
      } catch {
        // ignore
      }
    });
    cleanups.push(() => urlListener.remove());

    const stateListener = await App.addListener('appStateChange', ({ isActive }) => {
      document.documentElement.dataset.appActive = isActive ? '1' : '0';
    });
    cleanups.push(() => stateListener.remove());
  } catch {
    // Плагины недоступны — оболочка всё равно работает.
  }

  // Внешние ссылки (Telegram, Яндекс, SberJazz, .ics и т.п.) — в системный браузер.
  const onDocumentClick = async (event) => {
    const anchor = event.target?.closest?.('a[href]');
    if (!anchor) return;
    const href = anchor.getAttribute('href') || '';
    if (!/^https?:\/\//i.test(href)) return;

    let parsed;
    try {
      parsed = new URL(href, window.location.href);
    } catch {
      return;
    }

    const isWebViewOrigin = parsed.origin === window.location.origin;
    const isAppOrigin = Boolean(APP_BASE_URL) && parsed.origin === APP_BASE_URL;
    if (isWebViewOrigin && !isAppOrigin) return;

    event.preventDefault();
    event.stopPropagation();
    try {
      const { Browser } = await import('@capacitor/browser');
      await Browser.open({ url: parsed.href, presentationStyle: 'fullscreen' });
    } catch {
      window.open(parsed.href, '_system');
    }
  };
  document.addEventListener('click', onDocumentClick, true);
  cleanups.push(() => document.removeEventListener('click', onDocumentClick, true));

  // Сетевой статус — для баннера «нет интернета».
  try {
    const { Network } = await import('@capacitor/network');
    const status = await Network.getStatus();
    document.documentElement.dataset.online = status.connected ? '1' : '0';
    const listener = await Network.addListener('networkStatusChange', (next) => {
      document.documentElement.dataset.online = next.connected ? '1' : '0';
      window.dispatchEvent(
        new CustomEvent('kanban:network', { detail: { connected: next.connected } }),
      );
    });
    cleanups.push(() => listener.remove());
  } catch {
    // ignore
  }

  return () => cleanups.forEach((fn) => fn());
}
