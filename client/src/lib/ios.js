// iPhone / iPad Safari prints the whole page when print() is called from inside an iframe,
// so there a bill is opened on its own page and printed from there.
export const IOS = typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
