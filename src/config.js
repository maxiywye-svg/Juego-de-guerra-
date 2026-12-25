// ============================================================================
// CONFIGURACION GLOBAL — VANGUARD FIELD V7.2
// ============================================================================
export const VF_APP_VERSION = '7.2.0';
export const isTouchDevice = (() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined')
        return false;
    const ua = navigator.userAgent || '';
    const hasTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    const mobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet/i.test(ua);
    const iPadOs = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
    const coarse = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    return mobileUa || iPadOs || (hasTouch && coarse);
})();
