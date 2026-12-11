/* global window */

(function registerStripePayments(ns) {
    const { helpers } = ns.payments;

    /**
     * Stripe.js PaymentIntent flow (Beta — not production-verified yet).
     * Server must create a PaymentIntent and confirm/verify (see docs/payments.md).
     */
    class StripePaymentsPlugin {
        constructor() {
            this.name = 'stripe';
            this.maturity = 'beta';
            this.#stripe = null;
            this.#ready = false;
            this.#readyError = '';
            this.#inflight = false;
        }

        #stripe = null;
        #ready = false;
        #readyError = '';
        #inflight = false;

        #publishableKey() {
            return helpers.configString('stripePublishableKey');
        }

        #createIntentUrl() {
            return helpers.configString('stripeCreateIntentUrl');
        }

        #confirmUrl() {
            return helpers.configString('stripeConfirmUrl');
        }

        whenReady(done) {
            this.#init()
                .then(() => done())
                .catch((err) => {
                    this.#readyError = err?.message || String(err);
                    console.warn('stripe-payments (beta):', this.#readyError);
                    done({ error: this.#readyError });
                });
        }

        isAvailable() {
            return this.#ready && !this.#readyError
                && !!this.#publishableKey()
                && !!this.#createIntentUrl()
                && !!this.#confirmUrl();
        }

        grantsAllAccess() {
            return false;
        }

        async #init() {
            if (this.#ready) {
                return;
            }
            const key = this.#publishableKey();
            if (!key) {
                throw new Error('stripe-payments: config.stripePublishableKey is required');
            }
            if (!this.#createIntentUrl() || !this.#confirmUrl()) {
                throw new Error(
                    'stripe-payments: config.stripeCreateIntentUrl and stripeConfirmUrl are required',
                );
            }
            await helpers.loadScript('https://js.stripe.com/v3/', 'Stripe');
            if (typeof window.Stripe !== 'function') {
                throw new Error('stripe-payments: Stripe.js failed to load');
            }
            this.#stripe = window.Stripe(key);
            this.#ready = true;
        }

        async buy(request = {}) {
            if (this.#inflight) {
                return helpers.unavailableResult('Purchase already in progress');
            }
            if (!this.isAvailable()) {
                return helpers.unavailableResult(
                    this.#readyError || 'Stripe payments not configured (beta)',
                );
            }

            this.#inflight = true;
            try {
                await this.#init();
                const created = await helpers.postJson(this.#createIntentUrl(), {
                    item: request.item,
                });
                const clientSecret = created.clientSecret || created.client_secret;
                if (!clientSecret) {
                    throw new Error('stripe-payments: create-intent missing clientSecret');
                }

                const confirm = await this.#stripe.confirmCardPayment(clientSecret);
                if (confirm.error) {
                    if (confirm.error.type === 'validation_error'
                        || confirm.error.code === 'payment_intent_authentication_failure') {
                        return helpers.failureResult(confirm.error.message);
                    }
                    if (confirm.error.code === 'payment_intent_canceled') {
                        return helpers.cancelResult();
                    }
                    return helpers.failureResult(confirm.error.message);
                }

                const paymentIntentId = confirm.paymentIntent?.id
                    || created.paymentIntentId
                    || created.id;
                const entitlements = await helpers.postJson(this.#confirmUrl(), {
                    item: request.item,
                    paymentIntentId,
                });
                return { ok: true, entitlements };
            } catch (err) {
                return helpers.failureResult(err);
            } finally {
                this.#inflight = false;
            }
        }

        async renderButtons(container, request = {}) {
            if (!container) {
                throw new Error('stripe-payments: renderButtons requires a container');
            }
            container.replaceChildren();
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = 'Pay with card';
            button.className = 'adaptfully-stripe-button';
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

    ns.payments.Stripe = function stripePaymentsFactory() {
        return new StripePaymentsPlugin();
    };
}(window.adaptfully));
