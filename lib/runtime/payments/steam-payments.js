/* global window */

(function registerSteamPayments(ns) {
    const { helpers } = ns.payments;

    /**
     * Steamworks IAP / MicroTxn / DLC (Beta).
     * Uses `__ADAPTFULLY_STEAMWORKS__` from the Electron preload (same as steam-auth).
     * Server must verify ownership or finalize MicroTxn (see docs/payments.md).
     */
    class SteamPaymentsPlugin {
        constructor() {
            this.name = 'steam';
            this.maturity = 'beta';
            this.#steam = null;
            this.#ready = false;
            this.#readyError = '';
            this.#inflight = false;
        }

        #steam = null;
        #ready = false;
        #readyError = '';
        #inflight = false;

        #verifyUrl() {
            return helpers.configString('steamVerifyUrl')
                || helpers.configString('iapVerifyUrl');
        }

        #buyUrl() {
            return helpers.configString('steamBuyUrl');
        }

        whenReady(done) {
            this.#steam = window.__ADAPTFULLY_STEAMWORKS__ || null;
            if (!this.#steam) {
                this.#readyError = 'steam-payments (beta): __ADAPTFULLY_STEAMWORKS__ not found';
                console.warn(this.#readyError);
                done({ error: this.#readyError });
                return;
            }
            this.#ready = true;
            done();
        }

        isAvailable() {
            return this.#ready && !!this.#steam && !!this.#verifyUrl();
        }

        grantsAllAccess() {
            return false;
        }

        #steamId() {
            try {
                return String(this.#steam?.localplayer?.getSteamId?.() || '');
            } catch {
                return '';
            }
        }

        async buy(request = {}) {
            if (this.#inflight) {
                return helpers.unavailableResult('Purchase already in progress');
            }
            if (!this.isAvailable()) {
                return helpers.unavailableResult(
                    this.#readyError || 'Steam payments not configured (beta)',
                );
            }

            this.#inflight = true;
            try {
                const steamId = this.#steamId();
                const buyUrl = this.#buyUrl();
                let session = null;
                if (buyUrl) {
                    session = await helpers.postJson(buyUrl, {
                        item: request.item,
                        steamId,
                    });
                }

                // Optional overlay hint when the game server returns a store URL.
                const storeUrl = session?.storeUrl || session?.overlayUrl;
                if (storeUrl && this.#steam?.overlay?.activateToWebPage) {
                    this.#steam.overlay.activateToWebPage(String(storeUrl));
                }

                const entitlements = await helpers.postJson(this.#verifyUrl(), {
                    provider: 'steam',
                    item: request.item,
                    steamId,
                    session,
                });
                return { ok: true, entitlements };
            } catch (err) {
                return helpers.failureResult(err);
            } finally {
                this.#inflight = false;
            }
        }

        async restore() {
            if (!this.isAvailable()) {
                return helpers.unavailableResult(
                    this.#readyError || 'Steam payments not configured (beta)',
                );
            }
            try {
                const entitlements = await helpers.postJson(this.#verifyUrl(), {
                    provider: 'steam',
                    restore: true,
                    steamId: this.#steamId(),
                });
                return { ok: true, entitlements };
            } catch (err) {
                return helpers.failureResult(err);
            }
        }
    }

    ns.payments.Steam = function steamPaymentsFactory() {
        return new SteamPaymentsPlugin();
    };
}(window.adaptfully));
