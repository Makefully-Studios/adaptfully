# Payments (`adaptfully.get('payments')`)

Games talk to store / checkout providers through Adaptfully’s `payments` registration. One registration key, shared client contract; each plugin owns its server handshake.

```json
"registrations": {
  "payments": "paypal-payments"
}
```

```js
const payments = adaptfully.get('payments');

payments.whenReady((err) => { /* SDK / bridge ready */ });

if (payments.isAvailable()) {
  // show buy UI
  const result = await payments.buy({ item: 'combo' });
  if (result.ok) {
    // apply result.entitlements (game-defined)
  }
}

if (payments.grantsAllAccess()) {
  // paid-upfront build: seed local entitlements; optionally sync your backend
}
```

Show checkout only when `adaptfully.has('payments') && payments.isAvailable()`.  
Treat paid-upfront builds with `payments.grantsAllAccess()` (see `unlocked-payments`).

Adaptfully does **not** host payment APIs or entitlement databases. Your game server verifies purchases and grants access.

## Shared client contract

| Method | Purpose |
|--------|---------|
| `whenReady(cb)` | SDK / native bridge initialization |
| `isAvailable()` | Checkout may be offered |
| `grantsAllAccess()` | Unlock-all / paid-upfront policy (no store) |
| `buy({ item, container? })` | Start purchase; returns `{ ok, entitlements?, error?, reason? }` |
| `restore?.()` | Restore prior store purchases when supported |
| `renderButtons?.(container, { item, buttonType?, buttonClass?, onClick? })` | Official `<paypal-button>` (default `buynow` + `paypal-gold`); optional `onClick` overrides built-in `buy()` |

`item` is game-defined (SKU, bitmask, product key). Entitlement payload shape is also game-defined (whatever your capture/verify endpoint returns).

Persistent client behavior expected of plugins:

- Ignore overlapping `buy()` while a purchase is in flight
- Distinguish cancel vs failure when the SDK allows (`reason: 'cancel' | 'failure' | 'unavailable'`)
- Return server entitlements on success so the game can refresh access without a second round-trip when possible

## Plugins

| Plugin key | Maturity | Surface |
|------------|----------|---------|
| `paypal-payments` | Supported | Web (PayPal JS Web SDK v6) |
| `unlocked-payments` | Supported | Any paid-upfront / unlock-all build |
| `stripe-payments` | **Beta** | Web (Stripe.js) |
| `apple-payments` | **Beta** | iOS Capacitor (Wrapfully + `@capgo/native-purchases`) |
| `google-play-payments` | **Beta** | Android Capacitor (Wrapfully + `@capgo/native-purchases`) |
| `steam-payments` | **Beta** | Steam Electron (`__ADAPTFULLY_STEAMWORKS__`) |

Beta plugins ship for layout and docs; verify on real devices/stores before production.

---

## PayPal (`paypal-payments`) — Supported

### Client registration + config

```json
"registrations": { "payments": "paypal-payments" }
```

| Config key | Purpose |
|------------|---------|
| `paypalClientId` | REST app client id (required for standard one-time checkout) |
| `paypalCreateOrderUrl` | `POST` → create Orders v2 order; body `{ item }` |
| `paypalCaptureOrderUrl` | `POST` → capture order; body `{ orderId }` |
| `paypalEnvironment` | `production` (default) or `sandbox` |
| `paypalEnableVenmo` | `true` to request Venmo component (same create/capture contract) |
| `paypalRequestExtra` | Optional object or `() => object` merged into create/capture POST bodies (e.g. `{ p, user_id }` for game auth) |
| `paypalUseClientToken` | `true` only for vaulting/Fastlane (mutually exclusive with `clientId`) |
| `paypalClientTokenUrl` | Used only when `paypalUseClientToken` is `true` — `POST` → `{ clientToken }` |

### Server-side setup

1. **Credentials** — PayPal REST app (`client id` / `secret`). Allow your site origin for the JS SDK. Use sandbox credentials while testing.
2. **Create-order** — Authenticate the player. Map `item` to amount/name. Call PayPal `POST /v2/checkout/orders` with digital goods (`category: DIGITAL_GOODS`) and `NO_SHIPPING` as appropriate. Return `{ orderId }`. Persist a short-lived pending session keyed by order id.
3. **Capture-order** — Authenticate the player. `POST /v2/checkout/orders/{id}/capture`. On success, grant entitlements idempotently. Return the entitlement payload your game expects (e.g. `{ expansions: "15" }`).
4. **Client token (optional)** — Standard one-time checkout uses `paypalClientId` only. Set `paypalUseClientToken: true` plus `paypalClientTokenUrl` only for vaulting/Fastlane flows.
5. **Venmo** — Same Orders create/capture endpoints; eligibility is client/SDK config, not a second API.
6. **Not Adaptfully** — Refunds, disputes, and entitlement revocation stay on your backend (and PayPal webhooks if you use them).

---

## Unlocked (`unlocked-payments`) — Supported

### Client registration + config

```json
"registrations": { "payments": "unlocked-payments" }
```

No payment config keys. `isAvailable()` is always `false`; `grantsAllAccess()` is always `true`.

### Server-side setup

**None from Adaptfully.** The plugin does not call payment APIs.

Games decide how to interpret `grantsAllAccess()`:

- Seed local entitlements immediately, and/or
- Signal your existing backend (example: Entanglement sends `app=true` on `plus-sync` so the server sets full access; Steam sync may grant full access on identity).

That backend signaling is **game code**, not part of this plugin.

---

## Stripe (`stripe-payments`) — Beta

### Client registration + config

```json
"registrations": { "payments": "stripe-payments" }
```

| Config key | Purpose |
|------------|---------|
| `stripePublishableKey` | Publishable key (required) |
| `stripeCreateIntentUrl` | `POST` → `{ clientSecret }` for a PaymentIntent |
| `stripeConfirmUrl` | `POST` → verify Intent id and grant entitlements |

### Server-side setup

1. **Credentials** — Stripe secret key on the server; publishable key in client config.
2. **Create PaymentIntent** — Authenticated `POST`; body `{ item }`; return `{ clientSecret }` (and optionally `paymentIntentId`).
3. **Confirm / grant** — After Stripe.js `confirmCardPayment`, client posts `{ item, paymentIntentId }`. Server retrieves the Intent, confirms `succeeded`, grants entitlements idempotently, returns entitlement payload.
4. **Webhooks** — Prefer `payment_intent.succeeded` for reconciliation/refunds; do not rely on the browser alone.
5. **Beta** — Card Element / Payment Element UX and 3DS edge cases need game-level verification before production.

---

## Apple IAP (`apple-payments`) — Beta

### Client registration + config

```json
"registrations": { "payments": "apple-payments" }
```

Wrapfully sets `nativePurchases` and installs `@capgo/native-purchases` when this plugin is registered on a Capacitor platform.

| Config key | Purpose |
|------------|---------|
| `iapVerifyUrl` or `appleVerifyUrl` | `POST` verify / grant |
| `iapProductMap` | Optional map of game `item` → App Store product id |

### Server-side setup

1. **Credentials** — App Store Connect product ids; App Store Server API key (or verify receipts).
2. **Verify** — Client sends `{ provider: 'apple', item, productId, purchase }` (or restore payload). Validate the signed transaction / JWS. Grant entitlements idempotently.
3. **Notifications** — Handle App Store Server Notifications for refunds/revocations.
4. **Restore** — `restore()` re-reads store transactions and hits the same verify URL with `restore: true`.
5. **Beta** — Requires a real iOS Wrapfully build and sandbox Apple ID testing.

---

## Google Play Billing (`google-play-payments`) — Beta

### Client registration + config

```json
"registrations": { "payments": "google-play-payments" }
```

Wrapfully sets `nativePurchases` and installs `@capgo/native-purchases` when this plugin is registered.

| Config key | Purpose |
|------------|---------|
| `iapVerifyUrl` or `googlePlayVerifyUrl` | `POST` verify / acknowledge / grant |
| `iapProductMap` | Optional map of game `item` → Play product id |

### Server-side setup

1. **Credentials** — Play Console products; Google Play Android Developer API service account.
2. **Verify** — Client sends `{ provider: 'google-play', item, productId, purchase }`. Verify purchase token, **acknowledge** if required, grant entitlements idempotently.
3. **RTDN** — Real-time developer notifications for voids/refunds.
4. **Restore** — Same verify URL with `restore: true`.
5. **Beta** — Requires a real Android Wrapfully build and license testers.

---

## Steam (`steam-payments`) — Beta

### Client registration + config

```json
"registrations": { "payments": "steam-payments" }
```

Uses `__ADAPTFULLY_STEAMWORKS__` from Adaptfully’s Electron preload (same bridge as `steam-auth`). Registering `steam-payments` implies Steamworks preload when resolving build specs.

| Config key | Purpose |
|------------|---------|
| `steamVerifyUrl` or `iapVerifyUrl` | `POST` ownership check / MicroTxn finalize |
| `steamBuyUrl` | Optional `POST` to start MicroTxn / return overlay URL |

### Server-side setup

1. **Credentials** — Steam Web API publisher key; app / DLC / MicroTxn setup in Steamworks.
2. **DLC path** — Verify ownership for the Steam id + DLC; grant entitlements.
3. **MicroTxn path** — Init transaction on `steamBuyUrl`, complete after user approval, finalize on verify.
4. **Beta** — Overlay / MicroTxn authorization callback flow needs a live Steam build to verify.

---

## Switching providers

Keep game call sites on `adaptfully.get('payments')`. Change platform `registrations.payments` and bridge config. For Entanglement-style paid apps moving to store IAP later, swap `unlocked-payments` → `google-play-payments` / `apple-payments` and stop sending unlock-all backend signals once real receipts verify.
