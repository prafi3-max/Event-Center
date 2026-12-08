// ==========================================
// EVENTCENTER SHARED SUPABASE CLIENT
// ==========================================

const SUPABASE_URL = "https://mdcyegwahbgyesvetetd.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_em0Exl8pVQ6Fvzj4kcbb7A_wbDxNfKw";

const EVENTCENTER_APP_ROOT = (function () {
    const current = document.currentScript;
    if (current && current.src) {
        return new URL("../../", current.src).href;
    }
    return new URL(".", window.location.href).href;
})();

/**
 * Resolve a path relative to the EventCenter repository root.
 * Works both on localhost and under subpaths (e.g. GitHub Pages).
 */
function getAppUrl(relativePath) {
    return new URL(relativePath, EVENTCENTER_APP_ROOT).href;
}

const supabaseClient =
    window.supabase && typeof window.supabase.createClient === "function"
        ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
        : null;
