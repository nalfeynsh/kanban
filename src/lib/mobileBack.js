/**
 * Единая точка обработки системной кнопки «Назад» на Android.
 *
 * Мобильные экраны и модалки живут в разных компонентах, поэтому
 * приложение регистрирует один обработчик, который последовательно
 * закрывает верхний слой. Если закрывать нечего — нативная оболочка
 * выходит из приложения.
 */
let fallback = null;

export function setMobileBackFallback(handler) {
  fallback = typeof handler === 'function' ? handler : null;
  return () => {
    if (fallback === handler) fallback = null;
  };
}

export function handleMobileBack() {
  try {
    return Boolean(fallback?.());
  } catch {
    return false;
  }
}
