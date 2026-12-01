/** Name des Sitzungs-Cookies. `__Host-`: nur über HTTPS, nur für diese Domain, Pfad `/`. Ohne Node-Abhängigkeiten — auch die Middleware liest ihn. */
export const ADMIN_KEKS = process.env.NODE_ENV === 'production' ? '__Host-zl_admin' : 'zl_admin'
