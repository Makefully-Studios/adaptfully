/* global window */

/**
 * @typedef {Object} PaymentsBuyRequest
 * @property {string|number} item Game SKU / product key (game-defined)
 * @property {HTMLElement} [container] Optional mount point for branded buttons
 */

/**
 * @typedef {Object} PaymentsBuyResult
 * @property {boolean} ok
 * @property {string} [error]
 * @property {string} [reason] cancel | failure | unavailable | …
 * @property {Record<string, unknown>} [entitlements] Game-defined payload from verify/capture
 */

/**
 * @typedef {Object} PaymentsPlugin
 * @property {string} name
 * @property {string} [maturity] 'supported' | 'beta'
 * @property {(done: (err?: { error?: string }) => void) => void} whenReady
 * @property {() => boolean} isAvailable Checkout UI / buy() may be offered
 * @property {() => boolean} grantsAllAccess Paid-upfront / unlock-all builds (no store)
 * @property {(request: PaymentsBuyRequest) => Promise<PaymentsBuyResult>} buy
 * @property {() => Promise<PaymentsBuyResult>} [restore]
 * @property {(container: HTMLElement, request: PaymentsBuyRequest) => Promise<void>|void} [renderButtons]
 */

(function registerPaymentsHelpers(ns) {
    const helpers = {
        /**
         * @param {string} key
         * @param {unknown} [fallback]
         * @returns {unknown}
         */
        configValue(key, fallback) {
            if (!ns.has('config')) {
                return fallback;
            }
            const config = ns.get('config');
            if (config && config[key] != null) {
                return config[key];
            }
            return fallback;
        },

        /**
         * @param {string} key
         * @param {string} [fallback='']
         * @returns {string}
         */
        configString(key, fallback = '') {
            const raw = helpers.configValue(key, fallback);
            return typeof raw === 'string' ? raw.trim() : fallback;
        },

        /**
         * @param {string} url
         * @param {Record<string, unknown>} [body]
         * @param {RequestInit} [init]
         * @returns {Promise<Record<string, unknown>>}
         */
        async postJson(url, body = {}, init = {}) {
            if (!url) {
                throw new Error('payments: missing URL');
            }
            const response = await fetch(url, {
                method: 'POST',
                credentials: 'include',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    ...(init.headers || {}),
                },
                body: JSON.stringify(body),
                ...init,
            });
            let data = {};
            const text = await response.text();
            if (text) {
                try {
                    data = JSON.parse(text);
                } catch {
                    data = { raw: text };
                }
            }
            if (!response.ok) {
                const message = (data && (data.error || data.message))
                    || `HTTP ${response.status}`;
                const err = new Error(String(message));
                err.status = response.status;
                err.data = data;
                throw err;
            }
            return data && typeof data === 'object' ? data : {};
        },

        /**
         * @param {string} src
         * @param {string} [globalCheck]
         * @returns {Promise<void>}
         */
        loadScript(src, globalCheck) {
            return new Promise((resolve, reject) => {
                if (globalCheck) {
                    const parts = globalCheck.split('.');
                    let cur = window;
                    let ok = true;
                    for (const part of parts) {
                        if (!cur || cur[part] == null) {
                            ok = false;
                            break;
                        }
                        cur = cur[part];
                    }
                    if (ok) {
                        resolve();
                        return;
                    }
                }
                const existing = document.querySelector(`script[src="${src}"]`);
                if (existing) {
                    existing.addEventListener('load', () => resolve());
                    existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)));
                    return;
                }
                const script = document.createElement('script');
                script.src = src;
                script.async = true;
                script.onload = () => resolve();
                script.onerror = () => reject(new Error(`Failed to load ${src}`));
                document.head.appendChild(script);
            });
        },

        /**
         * @param {unknown} err
         * @param {string} [fallback]
         * @returns {PaymentsBuyResult}
         */
        failureResult(err, fallback = 'Purchase failed') {
            const message = err && typeof err === 'object' && 'message' in err
                ? String(err.message)
                : (typeof err === 'string' ? err : fallback);
            return { ok: false, error: message, reason: 'failure' };
        },

        cancelResult() {
            return { ok: false, reason: 'cancel', error: 'Purchase cancelled' };
        },

        unavailableResult(message = 'Payments unavailable') {
            return { ok: false, reason: 'unavailable', error: message };
        },
    };

    ns.payments = ns.payments || {};
    ns.payments.helpers = helpers;
}(window.adaptfully));
