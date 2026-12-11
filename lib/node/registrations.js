import fs from 'node:fs';
import path from 'node:path';
import { resolveRuntimeScript } from './paths.js';
import {
    ELECTRON_TARGETS,
    resolveElectronTargets,
} from './electron-targets.js';

/** @typedef {Record<string, string>} RegistrationMap */

/**
 * @typedef {Object} StandardPlugin
 * @property {string[]} scripts Runtime script paths relative to lib/runtime
 * @property {(registerKey: string) => string} registration
 * @property {string} [extScript] Optional HTML snippet injected before adaptfully scripts
 */

/** @type {Record<string, StandardPlugin>} */
export const STANDARD_PLUGINS = {
    'google-auth': {
        scripts: ['core.js', 'platform.js', 'auth/_helpers.js', 'auth/google-auth.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.auth.Google);`,
        extScript: '<script src="https://accounts.google.com/gsi/client" async defer></script>',
    },
    'steam-auth': {
        scripts: ['core.js', 'platform.js', 'auth/_helpers.js', 'auth/steam-auth.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.auth.Steam);`,
    },
    'epic-auth': {
        scripts: ['core.js', 'platform.js', 'auth/_helpers.js', 'auth/epic-auth.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.auth.Epic);`,
    },
    'social-auth': {
        scripts: ['core.js', 'platform.js', 'auth/_helpers.js', 'auth/social-auth.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.auth.Social);`,
    },
    'dev-auth': {
        scripts: ['core.js', 'platform.js', 'auth/_helpers.js', 'auth/dev-auth.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.auth.Dev);`,
    },
    'device-auth': {
        scripts: ['core.js', 'platform.js', 'auth/_helpers.js', 'auth/device-auth.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.auth.Device);`,
    },
    localStorage: {
        scripts: ['core.js', 'storage/_helpers.js', 'storage/local-storage.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.storage.LocalStorage());`,
    },
    indexedDB: {
        scripts: ['core.js', 'storage/_helpers.js', 'storage/indexed-db.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.storage.IndexedDB());`,
    },
    'http-analytics': {
        scripts: ['core.js', 'analytics/_helpers.js', 'analytics/http.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.analytics.Http());`,
    },
    'noop-analytics': {
        scripts: ['core.js', 'analytics/_helpers.js', 'analytics/noop.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.analytics.Noop());`,
    },
    'springroll-host': {
        scripts: ['core.js', 'host/_helpers.js', 'host/springroll-host.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.host.Springroll());`,
    },
    'car-host': {
        scripts: ['core.js', 'host/_helpers.js', 'host/car-host.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.host.Car());`,
    },
    'noop-host': {
        scripts: ['core.js', 'host/_helpers.js', 'host/noop-host.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.host.Noop());`,
    },
    'tv-host': {
        scripts: ['core.js', 'host/_helpers.js', 'host/tv-host.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.host.Tv());`,
    },
    'webview-capture': {
        scripts: ['core.js', 'capture/_helpers.js', 'capture/webview-capture.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.capture.Webview());`,
    },
    'electron-capture': {
        scripts: ['core.js', 'capture/_helpers.js', 'capture/electron-capture.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.capture.Electron());`,
    },
    'noop-capture': {
        scripts: ['core.js', 'capture/_helpers.js', 'capture/noop-capture.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.capture.Noop());`,
    },
    'web-files': {
        scripts: ['core.js', 'files/_helpers.js', 'files/web-files.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.files.Web());`,
    },
    'electron-files': {
        scripts: ['core.js', 'files/_helpers.js', 'files/electron-files.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.files.Electron());`,
    },
    'capacitor-files': {
        scripts: ['core.js', 'files/_helpers.js', 'files/capacitor-files.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.files.Capacitor());`,
    },
    'noop-files': {
        scripts: ['core.js', 'files/_helpers.js', 'files/noop-files.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.files.Noop());`,
    },
    'pwa-update': {
        scripts: ['core.js', 'update/_helpers.js', 'update/pwa-update.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.update.Pwa());`,
    },
    'noop-update': {
        scripts: ['core.js', 'update/_helpers.js', 'update/noop-update.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.update.Noop());`,
    },
    'paypal-payments': {
        scripts: ['core.js', 'payments/_helpers.js', 'payments/paypal-payments.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.payments.PayPal());`,
    },
    'unlocked-payments': {
        scripts: ['core.js', 'payments/_helpers.js', 'payments/unlocked-payments.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.payments.Unlocked());`,
    },
    'stripe-payments': {
        scripts: ['core.js', 'payments/_helpers.js', 'payments/stripe-payments.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.payments.Stripe());`,
    },
    'apple-payments': {
        scripts: ['core.js', 'payments/_helpers.js', 'payments/apple-payments.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.payments.Apple());`,
    },
    'google-play-payments': {
        scripts: ['core.js', 'payments/_helpers.js', 'payments/google-play-payments.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.payments.GooglePlay());`,
    },
    'steam-payments': {
        scripts: ['core.js', 'payments/_helpers.js', 'payments/steam-payments.js'],
        registration: (key) => `adaptfully.register('${key}', adaptfully.payments.Steam());`,
    },
};

/** Default Wrapfully builder → config.platforms key */
export const DEFAULT_BUILDER_PLATFORMS = {
    steam: 'steam',
    'steam-dev': 'steam',
    epic: 'epic',
    'epic-dev': 'epic',
    win: 'steam',
    'win-dev': 'steam',
    mac: 'steam',
    'mac-dev': 'steam',
    linux: 'steam',
    'linux-dev': 'steam',
    android: 'android',
    'android-dev': 'android',
    ios: 'ios',
    'ios-dev': 'ios',
    'ios-sim': 'ios',
    web: 'web',
    webapp: 'web', // deprecated alias → platform web
    uwp: 'uwp',
    webos: 'lgtv',
    'webos-dev': 'lgtv',
};

let warnedWebappDeprecation = false;

/**
 * `webapp` is a deprecated alias of Wrapfully family/route `web`.
 * Warn once per process, then return the canonical token.
 *
 * @param {string} [source='']
 * @returns {'web'}
 */
export function deprecateWebappAlias(source = '') {
    if (!warnedWebappDeprecation) {
        warnedWebappDeprecation = true;
        const where = source ? ` (${source})` : '';
        console.warn(
            `adaptfully: builder "webapp" is deprecated; use "web"${where}. `
            + 'Removed in Adaptfully v6.',
        );
    }

    return 'web';
}

/**
 * @param {string} token
 * @param {string} [source]
 * @returns {string}
 */
export function normalizeBuilderToken(token, source) {
    if (token === 'webapp') {
        return deprecateWebappAlias(source || 'builder');
    }

    return token;
}

/** @internal test helper */
export function resetWebappDeprecationWarning() {
    warnedWebappDeprecation = false;
}

const ADAPTFULLY_MARKER = '<!-- adaptfully -->';
const ADAPTFULLY_END_MARKER = '<!-- /adaptfully -->';

function readRuntimeScript(relativePath) {
    return fs.readFileSync(resolveRuntimeScript(relativePath), 'utf8');
}

/**
 * @param {RegistrationMap} registrations
 * @returns {{
 *   runtimeScripts: string[],
 *   extScripts: string[],
 *   deployScripts: string[],
 *   inlineRegistrations: string[],
 * }}
 */
export function collectRegistrationParts(registrations) {
    if (!registrations || typeof registrations !== 'object') {
        throw new Error('registrations must be an object');
    }

    const entries = Object.entries(registrations);
    const runtimeScripts = [];
    const extScripts = [];
    const deployScripts = [];
    const inlineRegistrations = [];

    for (const [registerKey, value] of entries) {
        if (!value || typeof value !== 'string') {
            throw new Error(`Invalid registration for "${registerKey}": expected a string`);
        }

        if (isDeployPath(value)) {
            const src = normalizeDeployScriptSrc(value);
            deployScripts.push({ key: registerKey, src });
            continue;
        }

        const plugin = STANDARD_PLUGINS[value];
        if (!plugin) {
            throw new Error(
                `Unknown Adaptfully plugin "${value}" for "${registerKey}". `
                + `Known plugins: ${Object.keys(STANDARD_PLUGINS).join(', ')}`,
            );
        }

        for (const script of plugin.scripts) {
            if (!runtimeScripts.includes(script)) {
                runtimeScripts.push(script);
            }
        }

        if (plugin.extScript && !extScripts.includes(plugin.extScript)) {
            extScripts.push(plugin.extScript);
        }

        inlineRegistrations.push(plugin.registration(registerKey));
    }

    return { runtimeScripts, extScripts, deployScripts, inlineRegistrations };
}

/**
 * @param {RegistrationMap} registrations
 */
export function resolveRegistrationAssets(registrations) {
    const { runtimeScripts, extScripts, deployScripts, inlineRegistrations } = collectRegistrationParts(registrations);

    return {
        runtimeScriptPaths: runtimeScripts.map((rel) => resolveRuntimeScript(rel)),
        inlineScript: inlineRegistrations.join('\n'),
        extScripts,
        deployScriptSrcs: deployScripts.map(({ src }) => src),
    };
}

function isDeployPath(value) {
    return value.startsWith('/') || value.startsWith('./') || value.includes('/');
}

/**
 * @param {string} value Deploy-relative script path from config
 * @returns {string} Value for HTML script src (leading `/` = site root; otherwise page-relative)
 */
function normalizeDeployScriptSrc(value) {
    if (value.startsWith('/')) {
        return value;
    }
    return value.replace(/^\.\//, '');
}

/**
 * @param {string} builder
 * @param {Record<string, { builders?: string[], registrations?: RegistrationMap }>} [platforms]
 * @returns {string | null}
 */
export function resolvePlatformKey(builder, platforms = {}) {
    if (!platforms || Object.keys(platforms).length === 0) {
        return null;
    }

    for (const [platformKey, platformConfig] of Object.entries(platforms)) {
        if (platformConfig?.builders?.includes(builder)) {
            return platformKey;
        }
    }

    if (platforms[builder]?.registrations) {
        return builder;
    }

    const mapped = DEFAULT_BUILDER_PLATFORMS[builder];
    if (mapped && platforms[mapped]) {
        return mapped;
    }

    if (platforms[builder]) {
        return builder;
    }

    return mapped ?? null;
}

/**
 * @param {RegistrationMap} registrations
 * @param {{ log?: (message: string) => void }} [options]
 */
export function buildAdaptfullyInjection(registrations, options = {}) {
    const log = options.log ?? (() => {});
    const parts = collectRegistrationParts(registrations);
    if (parts.runtimeScripts.length === 0
        && parts.extScripts.length === 0
        && parts.deployScripts.length === 0
        && parts.inlineRegistrations.length === 0) {
        return '';
    }

    for (const [registerKey, value] of Object.entries(registrations)) {
        if (isDeployPath(value)) {
            log(`adaptfully: registering ${registerKey} ← ${normalizeDeployScriptSrc(value)}`);
        } else {
            log(`adaptfully: registering ${registerKey} ← ${value}`);
        }
    }

    let block = `${ADAPTFULLY_MARKER}\n`;

    for (const extScript of parts.extScripts) {
        block += `${extScript}\n`;
    }

    const coreScript = 'core.js';
    const bootstrapScripts = parts.runtimeScripts.filter((script) => script === coreScript);
    const pluginScripts = parts.runtimeScripts.filter((script) => script !== coreScript);

    for (const script of bootstrapScripts) {
        block += `<script>\n${readRuntimeScript(script)}\n</script>\n`;
    }

    for (const { src } of parts.deployScripts) {
        block += `<script src="${src}"></script>\n`;
    }

    for (const script of pluginScripts) {
        block += `<script>\n${readRuntimeScript(script)}\n</script>\n`;
    }

    if (parts.inlineRegistrations.length > 0) {
        block += `<script>\n${parts.inlineRegistrations.join('\n')}\n</script>\n`;
    }

    block += `${ADAPTFULLY_END_MARKER}\n`;
    return block;
}

/**
 * @param {string} html
 * @param {string} injection
 */
export function injectAdaptfullyRegistrations(html, injection) {
    if (!injection) {
        return html;
    }

    const markerPattern = new RegExp(
        `${escapeRegExp(ADAPTFULLY_MARKER)}[\\s\\S]*?${escapeRegExp(ADAPTFULLY_END_MARKER)}\\n?`,
    );

    if (markerPattern.test(html)) {
        return html.replace(markerPattern, injection);
    }

    if (html.includes('<!-- scripts -->')) {
        return html.replace('<!-- scripts -->', `${injection}<!-- scripts -->`);
    }

    if (html.includes('</head>')) {
        return html.replace('</head>', `${injection}</head>`);
    }

    throw new Error(
        'Cannot inject Adaptfully registrations: HTML needs '
        + '<!-- adaptfully -->…<!-- /adaptfully -->, <!-- scripts -->, or </head>',
    );
}

/**
 * @param {string} platformKey
 * @param {{ config?: { platforms?: Record<string, { registrations?: RegistrationMap, builder?: string }> } }} pkg
 * @returns {{ platformKey: string, registrations: RegistrationMap | null }}
 */
export function resolvePlatformRegistrationsByKey(platformKey, pkg) {
    const platforms = pkg.config?.platforms ?? {};
    const registrations = platforms[platformKey]?.registrations ?? null;

    if (!registrations || Object.keys(registrations).length === 0) {
        return { platformKey, registrations: null };
    }

    return { platformKey, registrations };
}

/**
 * @param {string} platformKey
 * @param {{ config?: { platforms?: Record<string, { registrations?: RegistrationMap, builder?: string }> } }} pkg
 * @param {{ log?: (message: string) => void }} [options]
 * @returns {string}
 */
export function adaptfullyInjectionForPlatform(platformKey, pkg, options = {}) {
    const log = options.log ?? (() => {});
    const { registrations } = resolvePlatformRegistrationsByKey(platformKey, pkg);

    if (!registrations) {
        log(`adaptfully: no registrations configured for platform "${platformKey}"; skipping injection`);
        return '';
    }

    return buildAdaptfullyInjection(registrations, { log });
}

/**
 * Resolve the deployment target keys for a platform. A platform may declare a
 * `deployments` array (each entry maps to assets/meta/deployments/<key>/), which
 * lets one build fan out to multiple targets of the same platform type. When no
 * `deployments` array is present, the default is `["zip"]` (artifact download only).
 *
 * @param {string} platformKey
 * @param {{ config?: { platforms?: Record<string, { deployments?: string[] }> } }} pkg
 * @returns {string[]}
 */
export function resolveDeploymentsForPlatform(platformKey, pkg) {
    const deployments = pkg.config?.platforms?.[platformKey]?.deployments;

    if (Array.isArray(deployments) && deployments.length > 0) {
        for (const key of deployments) {
            if (typeof key !== 'string' || !key.length) {
                throw new Error(
                    `config.platforms.${platformKey}.deployments entries must be non-empty strings`,
                );
            }
        }
        return [...deployments];
    }

    return ['zip'];
}

/**
 * Absolute-or-cwd-relative path to a deployment's credential/publish folder.
 *
 * @param {string} deploymentKey
 * @param {string} [metaDir='assets/meta']
 * @returns {string}
 */
export function resolvePublishDir(deploymentKey, metaDir = 'assets/meta') {
    return path.join(metaDir, 'deployments', deploymentKey);
}

const BUILD_SIGNING_PACKAGERS = new Set(['capacitor']);

/**
 * Credential folders to ship with `adaptfully build` (zip artifact) when the
 * Wrapfully builder needs signing material — e.g. ios-dev → deployments/ios.
 * Upload-only targets (SFTP, Play, ASC) are not included.
 *
 * @param {string} platformKey
 * @param {object} pkg
 * @param {string} [metaDir='assets/meta']
 * @returns {string[]} Absolute paths to existing deployment dirs
 */
export function resolveBuildCredentialDirs(platformKey, pkg, metaDir = 'assets/meta') {
    const platform = pkg?.config?.platforms?.[platformKey];
    const packager = platform?.packager;
    if (!BUILD_SIGNING_PACKAGERS.has(packager)) {
        return [];
    }

    const credentialKey = DEFAULT_BUILDER_PLATFORMS[platformKey] ?? platformKey;
    const dir = path.resolve(resolvePublishDir(credentialKey, metaDir));
    return fs.existsSync(dir) ? [dir] : [];
}

const MOBILE_TARGETS = new Set([
    'android', 'android-dev', 'ios', 'ios-dev', 'ios-sim',
]);

export { ELECTRON_TARGETS };

/**
 * @param {string} target
 * @returns {string | null}
 */
export function resolveFamilyFromTarget(target) {
    if (ELECTRON_TARGETS.has(target)) {
        return 'electron';
    }
    if (MOBILE_TARGETS.has(target)) {
        return 'capacitor';
    }
    if (target === 'pwa') {
        return 'pwa';
    }
    if (target === 'webos' || target === 'webos-dev') {
        return 'webos';
    }
    if (target === 'web') {
        return 'web';
    }
    if (target === 'webapp') {
        deprecateWebappAlias('resolveFamilyFromTarget');
        return 'web';
    }
    if (target === 'uwp') {
        return 'uwp';
    }
    return null;
}

/**
 * @param {string[]} targets
 * @param {string} [packager]
 */
export function resolveFamily(targets, packager) {
    const normalizedTargets = targets.map((target) => normalizeBuilderToken(target, 'resolveFamily'));

    if (normalizedTargets.length === 1 && normalizedTargets[0] === 'pwa') {
        return 'pwa';
    }
    if (normalizedTargets.length === 1 && (normalizedTargets[0] === 'webos' || normalizedTargets[0] === 'webos-dev')) {
        return 'webos';
    }
    if (normalizedTargets.length === 1 && normalizedTargets[0] === 'web') {
        return 'web';
    }

    if (packager === 'electron') {
        return 'electron';
    }
    if (packager === 'cordova') {
        throw new Error(
            'Cordova/PhoneGap is no longer supported. Remove packager: "cordova" '
            + '(or set packager: "capacitor") and use Capacitor for android/ios builds.',
        );
    }
    if (packager === 'capacitor') {
        return 'capacitor';
    }

    const families = [...new Set(normalizedTargets.map((target) => resolveFamilyFromTarget(target)).filter(Boolean))];

    if (families.length === 1) {
        return families[0];
    }

    throw new Error(`Cannot resolve builder family for targets [${targets.join(', ')}]`);
}

/**
 * @param {object | undefined} platform
 * @returns {boolean}
 */
function platformUsesSocialAuth(platform) {
    if (!platform?.registrations) {
        return false;
    }
    return Object.values(platform.registrations).includes('social-auth');
}

/**
 * @param {string} platformKey
 * @param {{ builder?: string | string[] } | undefined} platform
 * @returns {string | string[]}
 */
function defaultPlatformBuilder(platformKey, platform) {
    if (platform?.builder != null) {
        return platform.builder;
    }
    if (platformKey === 'epic') {
        return ['win', 'mac'];
    }
    if (platformKey === 'epic-dev') {
        return ['win-dev', 'mac-dev'];
    }
    return platformKey === 'web' ? 'web' : platformKey;
}

function platformUsesWebviewCapture(platform) {
    if (!platform?.registrations) {
        return false;
    }
    return Object.values(platform.registrations).includes('webview-capture');
}

function platformUsesCapacitorFiles(platform) {
    if (!platform?.registrations) {
        return false;
    }
    return Object.values(platform.registrations).includes('capacitor-files');
}

function platformUsesNativePurchases(platform) {
    if (!platform?.registrations) {
        return false;
    }
    const values = Object.values(platform.registrations);
    return values.includes('apple-payments') || values.includes('google-play-payments');
}

function platformUsesSteamPayments(platform) {
    if (!platform?.registrations) {
        return false;
    }
    return Object.values(platform.registrations).includes('steam-payments');
}

/**
 * @param {string[]} rawTargets
 * @param {string} [packager]
 * @param {{ electronPackaging?: unknown, steamworks?: boolean, eos?: boolean }} [options]
 */
function normalizeElectronBuildTargets(rawTargets, packager, options = {}) {
    const family = resolveFamily(rawTargets, packager);
    if (family !== 'electron') {
        return {
            family,
            targets: rawTargets,
            builderTokens: rawTargets,
            formatsByOs: {},
            // deprecated: remove in Adaptfully v6
            electronPackaging: (options.steamworks || options.eos)
                ? 'dir'
                : (options.electronPackaging === 'installer' ? 'installer' : 'dir'),
        };
    }

    // Steam/Epic depot flows stay on unpacked OS trees; ignore installer shim.
    const packagingInput = (options.steamworks || options.eos)
        ? undefined
        : options.electronPackaging;
    const resolved = resolveElectronTargets(rawTargets, packagingInput, {
        removalVersion: 'v6',
    });
    const hasPacked = Object.values(resolved.formatsByOs)
        .some((formats) => formats.some((format) => format !== 'dir'));

    return {
        family,
        targets: resolved.peerTargets,
        builderTokens: resolved.builderTokens,
        formatsByOs: resolved.formatsByOs,
        // deprecated: derived for older callers; remove in Adaptfully v6
        electronPackaging: hasPacked ? 'installer' : 'dir',
    };
}

/**
 * @param {string} platformKey
 * @param {{ config?: { platforms?: Record<string, { builder?: string | string[], packager?: string, steamworks?: boolean, socialLogin?: boolean | object, webviewCapture?: boolean, filePicker?: boolean, electronPackaging?: string, fileAssociations?: object[], registrations?: Record<string, string>, deployments?: string[] }> } }} pkg
 */
export function resolveBuildSpec(platformKey, pkg) {
    const platform = pkg.config?.platforms?.[platformKey];
    const builder = defaultPlatformBuilder(platformKey, platform);
    const rawTargets = (Array.isArray(builder) ? [...builder] : [builder])
        .map((token) => normalizeBuilderToken(token, `platforms.${platformKey}.builder`));
    const socialLogin = platform?.socialLogin === true
        || (typeof platform?.socialLogin === 'object' && platform.socialLogin != null)
        || platformUsesSocialAuth(platform);
    const webviewCapture = platform?.webviewCapture === true
        || platformUsesWebviewCapture(platform);
    const filePicker = platform?.filePicker === true
        || platformUsesCapacitorFiles(platform);
    const nativePurchases = platform?.nativePurchases === true
        || platformUsesNativePurchases(platform);
    const steamPayments = platformUsesSteamPayments(platform);
    const steamworks = platform?.steamworks === true || steamPayments;
    const eos = platform?.eos === true || platformKey === 'epic' || platformKey === 'epic-dev';
    const normalized = normalizeElectronBuildTargets(rawTargets, platform?.packager, {
        electronPackaging: platform?.electronPackaging,
        steamworks,
        eos,
    });
    const fileAssociations = Array.isArray(platform?.fileAssociations)
        ? platform.fileAssociations
        : [];

    return {
        family: normalized.family,
        targets: normalized.targets,
        builderTokens: normalized.builderTokens,
        formatsByOs: normalized.formatsByOs,
        platformKey,
        steamworks,
        eos,
        socialLogin,
        webviewCapture,
        filePicker,
        nativePurchases,
        steamPayments,
        fileAssociations,
        electronPackaging: normalized.electronPackaging,
        deployments: resolveDeploymentsForPlatform(platformKey, pkg),
    };
}

/**
 * @param {string} platformKey
 * @param {{ config?: { platforms?: Record<string, { builder?: string | string[] }> } }} pkg
 */
export function resolveBuilderForPlatform(platformKey, pkg) {
    return resolveBuildSpec(platformKey, pkg).family;
}

/**
 * @param {string} arg CLI platform or Wrapfully builder name
 * @param {{ config?: { platforms?: Record<string, { builder?: string }> } }} pkg
 */
export function resolveCliPlatformAndBuilder(arg, pkg) {
    const platforms = pkg.config?.platforms ?? {};
    const normalizedArg = normalizeBuilderToken(arg, 'CLI');

    if (platforms[normalizedArg]) {
        const spec = resolveBuildSpec(normalizedArg, pkg);
        return {
            platformKey: normalizedArg,
            builder: spec.family,
            buildSpec: spec,
        };
    }

    // Legacy: `adaptfully deploy webapp` → platform web, Wrapfully route web
    if (arg === 'webapp' && platforms.web) {
        const spec = resolveBuildSpec('web', pkg);
        return {
            platformKey: 'web',
            builder: spec.family,
            buildSpec: spec,
        };
    }

    return {
        platformKey: resolvePlatformKey(normalizedArg, platforms) ?? normalizedArg,
        builder: normalizedArg,
    };
}

function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
