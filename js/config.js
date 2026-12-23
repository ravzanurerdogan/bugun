// GitHub Pages sunucu kodu çalıştıramaz; oradan açılınca Vercel'deki fonksiyonlar kullanılır.
const REMOTE_API = 'https://bugun-ctsm.vercel.app/';
export const apiUrl = (path, host = globalThis.location?.hostname ?? '') => (host.endsWith('.github.io') ? REMOTE_API : '') + path;
