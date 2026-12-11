/* global window */

(function registerPaypalPayments(ns) {
    const { helpers } = ns.payments;

    /**
     * PayPal JS Web SDK v6 one-time payments (Supported).
     * Server must implement create-order + capture-order (see docs/payments.md).
     */
    class PaypalPaymentsPlugin {
        constructor() {
            this.name = 'paypal';
            this.maturity = 'supported';
            this.#sdk = null;
            this.#instance = null;
            this.#ready = false;
            this.#readyError = '';
            this.#inflight = false;
        }

        #sdk = null;
        #instance = null;
        #ready = false;
        #readyError = '';
        #inflight = false;

        #clientId() {
            return helpers.configString('paypalClientId');
        }

        #createOrderUrl() {
            return helpers.configString('paypalCreateOrderUrl');
        }

        #captureOrderUrl() {
            return helpers.configString('paypalCaptureOrderUrl');
        }

        #clientTokenUrl() {
            return helpers.configString('paypalClientTokenUrl');
        }

        #environment() {
            const env = helpers.configString('paypalEnvironment', 'production');
            return env === 'sandbox' ? 'sandbox' : 'production';
        }

        #enableVenmo() {
            return helpers.configValue('paypalEnableVenmo', false) === true;
        }

        /**
         * Optional body fields for create/capture (object or () => object).
         * Games use this for player auth (e.g. `{ p, user_id }`).
         * @param {{ item?: unknown, orderId?: string, phase: 'create' | 'capture' }} ctx
         */
        #requestExtra(ctx) {
            const raw = helpers.configValue('paypalRequestExtra', null);
            let extra = raw;
            if (typeof raw === 'function') {
                try {
                    extra = raw(ctx);
                } catch (err) {
                    console.warn('paypal-payments: paypalRequestExtra failed', err);
                    extra = null;
                }
            }
            if (!extra || typeof extra !== 'object') {
                return {};
            }
            return { ...extra };
        }

        whenReady(done) {
            this.#init()
                .then(() => done())
                .catch((err) => {
                    this.#readyError = err?.message || String(err);
                    console.error('paypal-payments:', this.#readyError);
                    done({ error: this.#readyError });
                });
        }

        isAvailable() {
            // Config-gated so the buy UI can show before SDK preload finishes.
            // buy() / whenReady() still call #init() before checkout.
            return !this.#readyError
                && !!this.#clientId()
                && !!this.#createOrderUrl()
                && !!this.#captureOrderUrl();
        }

        grantsAllAccess() {
            return false;
        }

        async #init() {
            if (this.#ready) {
                return;
            }
            const clientId = this.#clientId();
            if (!clientId) {
                throw new Error('paypal-payments: config.paypalClientId is required');
            }
            if (!this.#createOrderUrl() || !this.#captureOrderUrl()) {
                throw new Error(
                    'paypal-payments: config.paypalCreateOrderUrl and paypalCaptureOrderUrl are required',
                );
            }

            const coreSrc = this.#environment() === 'sandbox'
                ? 'https://www.sandbox.paypal.com/web-sdk/v6/core.js'
                : 'https://www.paypal.com/web-sdk/v6/core.js';
            await helpers.loadScript(coreSrc, 'paypal');

            const paypal = window.paypal;
            if (!paypal?.createInstance) {
                throw new Error('paypal-payments: PayPal Web SDK v6 createInstance unavailable');
            }

            // Standard one-time checkout uses clientId only (mutually exclusive with clientToken).
            // Opt in with paypalUseClientToken + paypalClientTokenUrl for vaulting/Fastlane.
            let clientToken = '';
            const useClientToken = helpers.configValue('paypalUseClientToken', false) === true;
            const tokenUrl = this.#clientTokenUrl();
            if (useClientToken && tokenUrl) {
                const tokenPayload = await helpers.postJson(tokenUrl, {
                    ...this.#requestExtra({ item: null, phase: 'create' }),
                });
                clientToken = String(
                    tokenPayload.clientToken
                    || tokenPayload.client_token
                    || '',
                );
                if (!clientToken) {
                    throw new Error('paypal-payments: client-token response missing clientToken');
                }
            }

            const components = ['paypal-payments'];
            if (this.#enableVenmo()) {
                components.push('venmo-payments');
            }

            const createOptions = {
                components,
                pageType: 'checkout',
            };
            if (clientToken) {
                createOptions.clientToken = clientToken;
            } else {
                createOptions.clientId = clientId;
            }

            this.#sdk = paypal;
            this.#instance = await paypal.createInstance(createOptions);
            this.#ready = true;
        }

        async #createOrder(item) {
            const data = await helpers.postJson(this.#createOrderUrl(), {
                item,
                ...this.#requestExtra({ item, phase: 'create' }),
            });
            const orderId = data.orderId || data.id || data.order_id;
            if (!orderId) {
                throw new Error('paypal-payments: create-order response missing orderId');
            }
            return String(orderId);
        }

        async #captureOrder(orderId) {
            return helpers.postJson(this.#captureOrderUrl(), {
                orderId,
                ...this.#requestExtra({ orderId, phase: 'capture' }),
            });
        }

        async #startSession(orderId) {
            const instance = this.#instance;
            if (!instance) {
                throw new Error('paypal-payments: SDK not ready');
            }

            return new Promise((resolve, reject) => {
                const onApprove = async (data) => {
                    try {
                        const id = data?.orderId || data?.orderID || orderId;
                        const entitlements = await this.#captureOrder(id);
                        resolve({ ok: true, entitlements });
                    } catch (err) {
                        reject(err);
                    }
                };
                const onCancel = () => resolve(helpers.cancelResult());
                const onError = (err) => reject(err || new Error('PayPal checkout error'));

                let session;
                if (typeof instance.createPayPalOneTimePaymentSession === 'function') {
                    session = instance.createPayPalOneTimePaymentSession({
                        onApprove,
                        onCancel,
                        onError,
                    });
                } else if (typeof instance.createOneTimePaymentSession === 'function') {
                    session = instance.createOneTimePaymentSession({
                        onApprove,
                        onCancel,
                        onError,
                    });
                } else {
                    reject(new Error(
                        'paypal-payments: no one-time payment session API on SDK instance',
                    ));
                    return;
                }

                const start = session.start || session.startPayment;
                if (typeof start !== 'function') {
                    reject(new Error('paypal-payments: payment session has no start()'));
                    return;
                }

                // v6: start({ presentationMode }, Promise<{ orderId }>) — not a bare orderId.
                Promise.resolve(start.call(
                    session,
                    { presentationMode: 'auto' },
                    Promise.resolve({ orderId }),
                )).catch(reject);
            });
        }

        async buy(request = {}) {
            if (this.#inflight) {
                return helpers.unavailableResult('Purchase already in progress');
            }
            if (!this.isAvailable()) {
                return helpers.unavailableResult(
                    this.#readyError || 'PayPal payments not configured',
                );
            }

            this.#inflight = true;
            try {
                await this.#init();
                if (this.#readyError) {
                    return helpers.unavailableResult(this.#readyError);
                }
                const orderId = await this.#createOrder(request.item);
                return await this.#startSession(orderId);
            } catch (err) {
                return helpers.failureResult(err);
            } finally {
                this.#inflight = false;
            }
        }

        async renderButtons(container, request = {}) {
            if (!container) {
                throw new Error('paypal-payments: renderButtons requires a container');
            }
            container.replaceChildren();
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = 'PayPal';
            button.className = 'adaptfully-paypal-button';
            button.addEventListener('click', async () => {
                button.disabled = true;
                try {
                    const result = await this.buy(request);
                    container.dispatchEvent(new CustomEvent('adaptfully-payments', {
                        detail: result,
                        bubbles: true,
                    }));
                } finally {
                    button.disabled = false;
                }
            });
            container.appendChild(button);
        }
    }

    ns.payments.PayPal = function paypalPaymentsFactory() {
        return new PaypalPaymentsPlugin();
    };
}(window.adaptfully));
