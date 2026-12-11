/* global window */

(function registerGooglePlayPayments(ns) {
    const { helpers } = ns.payments;

    /**
     * Google Play Billing via Capacitor / Capgo NativePurchases (Beta).
     * Wrapfully installs `@capgo/native-purchases` when this plugin is registered.
     */
    class GooglePlayPaymentsPlugin {
        constructor() {
            this.name = 'google-play';
            this.maturity = 'beta';
            this.#bridge = null;
            this.#ready = false;
            this.#readyError = '';
            this.#inflight = false;
        }

        #bridge = null;
        #ready = false;
        #readyError = '';
        #inflight = false;

        #verifyUrl() {
            return helpers.configString('iapVerifyUrl')
                || helpers.configString('googlePlayVerifyUrl');
        }

        #productId(item) {
            const map = helpers.configValue('iapProductMap', null);
            if (map && typeof map === 'object' && item != null && map[item] != null) {
                return String(map[item]);
            }
            return item == null ? '' : String(item);
        }

        #resolveBridge() {
            const cap = window.Capacitor?.Plugins;
            return cap?.NativePurchases
                || window.NativePurchases
                || window.__ADAPTFULLY_IAP__
                || null;
        }

        whenReady(done) {
            this.#bridge = this.#resolveBridge();
            if (!this.#bridge) {
                this.#readyError = 'google-play-payments (beta): NativePurchases bridge not found';
                console.warn(this.#readyError);
                done({ error: this.#readyError });
                return;
            }
            this.#ready = true;
            done();
        }

        isAvailable() {
            return this.#ready && !!this.#bridge && !!this.#verifyUrl();
        }

        grantsAllAccess() {
            return false;
        }

        async #purchase(productId) {
            const bridge = this.#bridge;
            if (typeof bridge.purchaseProduct === 'function') {
                return bridge.purchaseProduct({ productIdentifier: productId });
            }
            if (typeof bridge.purchase === 'function') {
                return bridge.purchase({ productId });
            }
            throw new Error('google-play-payments: bridge has no purchaseProduct/purchase');
        }

        async #restorePurchases() {
            const bridge = this.#bridge;
            if (typeof bridge.restorePurchases === 'function') {
                return bridge.restorePurchases();
            }
            if (typeof bridge.restore === 'function') {
                return bridge.restore();
            }
            throw new Error('google-play-payments: bridge has no restorePurchases');
        }

        async buy(request = {}) {
            if (this.#inflight) {
                return helpers.unavailableResult('Purchase already in progress');
            }
            if (!this.isAvailable()) {
                return helpers.unavailableResult(
                    this.#readyError || 'Google Play Billing not configured (beta)',
                );
            }

            this.#inflight = true;
            try {
                const productId = this.#productId(request.item);
                if (!productId) {
                    throw new Error('google-play-payments: missing product id for item');
                }
                const purchase = await this.#purchase(productId);
                const entitlements = await helpers.postJson(this.#verifyUrl(), {
                    provider: 'google-play',
                    item: request.item,
                    productId,
                    purchase,
                });
                return { ok: true, entitlements };
            } catch (err) {
                const message = err?.message || String(err);
                if (/cancel/i.test(message)) {
                    return helpers.cancelResult();
                }
                return helpers.failureResult(err);
            } finally {
                this.#inflight = false;
            }
        }

        async restore() {
            if (!this.isAvailable()) {
                return helpers.unavailableResult(
                    this.#readyError || 'Google Play Billing not configured (beta)',
                );
            }
            try {
                const restored = await this.#restorePurchases();
                const entitlements = await helpers.postJson(this.#verifyUrl(), {
                    provider: 'google-play',
                    restore: true,
                    purchase: restored,
                });
                return { ok: true, entitlements };
            } catch (err) {
                return helpers.failureResult(err);
            }
        }
    }

    ns.payments.GooglePlay = function googlePlayPaymentsFactory() {
        return new GooglePlayPaymentsPlugin();
    };
}(window.adaptfully));
