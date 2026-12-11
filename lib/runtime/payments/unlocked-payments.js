/* global window */

(function registerUnlockedPayments(ns) {
    const { helpers } = ns.payments;

    /**
     * Paid-upfront / unlock-all builds: no checkout UI.
     * Games that also grant server-side entitlements (e.g. Entanglement plus-sync
     * `app=true`) should key that off `grantsAllAccess()` in game code.
     */
    class UnlockedPaymentsPlugin {
        constructor() {
            this.name = 'unlocked';
            this.maturity = 'supported';
        }

        whenReady(done) {
            done();
        }

        isAvailable() {
            return false;
        }

        grantsAllAccess() {
            return true;
        }

        async buy() {
            return {
                ok: true,
                entitlements: { grantsAllAccess: true },
            };
        }

        async restore() {
            return {
                ok: true,
                entitlements: { grantsAllAccess: true },
            };
        }
    }

    ns.payments.Unlocked = function unlockedPaymentsFactory() {
        void helpers;
        return new UnlockedPaymentsPlugin();
    };
}(window.adaptfully));
