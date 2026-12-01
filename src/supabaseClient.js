import { createClient } from '@supabase/supabase-js';
import { APP_BASE_URL, IS_NATIVE } from './lib/appConfig';

/**
 * Конфигурация Supabase.
 *
 * Значения подставляются из переменных окружения (Layero / .env),
 * чтобы не держать локальные адреса в коде и не зависеть от сборки.
 * Fallback оставлен для локальной разработки и совместимости.
 *
 * В production запросы идут на свой же домен: server.js проксирует
 * /auth, /rest, /storage и /realtime в Supabase. Так браузеры из РФ
 * не зависят от доступности *.supabase.co (Cloudflare).
 * Отключить прокси можно переменной VITE_SUPABASE_DIRECT=1.
 */
const envUrl = import.meta.env.VITE_SUPABASE_URL || '';
const DIRECT_URL = 'https://theybeeteusxwxboczhe.supabase.co';

/*
 * В APK/IPA приложение загружено с https://localhost, поэтому «свой домен»
 * для прокси — это production-адрес. В браузере — текущий origin.
 */
const proxyBase = IS_NATIVE
  ? APP_BASE_URL || window.location.origin
  : window.location.origin;

const useSameOrigin =
  import.meta.env.PROD &&
  typeof window !== 'undefined' &&
  !import.meta.env.VITE_SUPABASE_DIRECT &&
  Boolean(proxyBase);

const supabaseUrl = useSameOrigin ? proxyBase : envUrl || DIRECT_URL;

const supabaseKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_kKouck2JRHJt04F0cMHk8g_alzlnidd';

export const SUPABASE_URL = supabaseUrl;

/**
 * Адрес callback в Supabase — его нужно указать в приложении Яндекса.
 * Всегда прямой адрес Supabase, а не прокси: callback обслуживает Supabase.
 */
export const OAUTH_CALLBACK_URL = `${envUrl || DIRECT_URL}/auth/v1/callback`;

export const supabase = createClient(supabaseUrl, supabaseKey);

/**
 * Адрес возврата после подтверждения почты / OAuth.
 * Строится от текущего origin, а не от захардкоженного localhost —
 * иначе на production пользователь улетает на localhost:5173.
 */
export function authRedirectUrl() {
  if (typeof window === 'undefined') return undefined;
  // Из нативной оболочки возвращаем на production-страницу: письма
  // подтверждения и приглашения открываются в браузере.
  if (IS_NATIVE) return `${APP_BASE_URL || DIRECT_URL}/`;
  const { origin, pathname } = window.location;
  return `${origin}${pathname}`;
}

export const IS_CONFIGURED = Boolean(supabaseUrl && supabaseKey);
