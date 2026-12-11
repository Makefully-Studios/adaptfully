import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
    buildAdaptfullyInjection,
    injectAdaptfullyRegistrations,
    adaptfullyInjectionForPlatform,
    resolveBuildCredentialDirs,
    resolveBuildSpec,
    resolveDeploymentsForPlatform,
    resolveFamily,
    resolveFamilyFromTarget,
    resolvePlatformKey,
    resolvePlatformRegistrationsByKey,
    resolvePublishDir,
} from '../lib/node/registrations.js';

describe('registrations', () => {
    it('resolves platform from explicit builders list', () => {
        const platforms = {
            desktop: { builders: ['win', 'mac', 'linux'], registrations: { auth: 'steam-auth' } },
        };
        assert.equal(resolvePlatformKey('win', platforms), 'desktop');
    });

    it('resolves platform from default builder map', () => {
        const platforms = {
            steam: { registrations: { auth: 'steam-auth' } },
        };
        assert.equal(resolvePlatformKey('win', platforms), 'steam');
    });

    it('returns null when no platforms are configured', () => {
        assert.equal(resolvePlatformKey('steam', {}), null);
    });

    it('builds injection for standard auth plugin', () => {
        const logs = [];
        const injection = buildAdaptfullyInjection({ auth: 'google-auth' }, { log: (m) => logs.push(m) });
        assert.match(injection, /<!-- adaptfully -->/);
        assert.match(injection, /adaptfully\.register\('auth', adaptfully\.auth\.Google\)/);
        assert.match(injection, /accounts\.google\.com\/gsi\/client/);
        assert.match(injection, /adaptfully\.auth\.Google/);
        assert.deepEqual(logs, ['adaptfully: registering auth ← google-auth']);
    });

    it('builds injection for custom deploy script', () => {
        const logs = [];
        const injection = buildAdaptfullyInjection({
            auth: 'steam-auth',
            storage: '/javascript/custom-storage-solution.js',
        }, { log: (m) => logs.push(m) });
        assert.match(injection, /adaptfully\.register\('auth', adaptfully\.auth\.Steam\)/);
        assert.match(injection, /<script src="\/javascript\/custom-storage-solution\.js"><\/script>/);
        assert.doesNotMatch(injection, /adaptfully\.register\('storage'/);
        assert.deepEqual(logs, [
            'adaptfully: registering auth ← steam-auth',
            'adaptfully: registering storage ← /javascript/custom-storage-solution.js',
        ]);
    });

    it('builds injection for page-relative deploy script', () => {
        const injection = buildAdaptfullyInjection({
            storage: 'javascript/adaptfully-bridge.js',
        });
        assert.match(injection, /<script src="javascript\/adaptfully-bridge\.js"><\/script>/);
        assert.doesNotMatch(injection, /src="\/javascript\/adaptfully-bridge\.js"/);
    });

    it('loads deploy scripts after core and before auth plugins', () => {
        const injection = buildAdaptfullyInjection({
            auth: 'google-auth',
            storage: 'localStorage',
            config: 'javascript/adaptfully-config.js',
        });
        const coreIndex = injection.indexOf('class Adaptfully');
        const configIndex = injection.indexOf('<script src="javascript/adaptfully-config.js"></script>');
        const googleIndex = injection.indexOf('registerGoogleAuth');
        assert.ok(coreIndex >= 0 && configIndex > coreIndex && googleIndex > configIndex);
    });

    it('replaces adaptfully marker block in html', () => {
        const html = '<html><head><!-- adaptfully --><!-- /adaptfully --></head><body></body></html>';
        const injection = buildAdaptfullyInjection({ auth: 'dev-auth' });
        const result = injectAdaptfullyRegistrations(html, injection);
        assert.match(result, /adaptfully\.auth\.Dev/);
        assert.doesNotMatch(result, /<!-- adaptfully -->\s*<!-- \/adaptfully -->/);
    });

    it('injects before scripts marker when adaptfully marker absent', () => {
        const html = '<html><head><!-- scripts --></head></html>';
        const injection = buildAdaptfullyInjection({ auth: 'dev-auth' });
        const result = injectAdaptfullyRegistrations(html, injection);
        assert.ok(result.indexOf('adaptfully.auth.Dev') < result.indexOf('<!-- scripts -->'));
    });

    it('reads registrations from package config for platform', () => {
        const pkg = {
            config: {
                platforms: {
                    steam: {
                        registrations: {
                            auth: 'steam-auth',
                        },
                    },
                },
            },
        };
        const injection = adaptfullyInjectionForPlatform('steam', pkg);
        assert.match(injection, /adaptfully\.auth\.Steam/);
    });

    it('returns empty injection when registrations are missing', () => {
        const pkg = { config: { platforms: { steam: {} } } };
        const logs = [];
        const injection = adaptfullyInjectionForPlatform('steam', pkg, { log: (m) => logs.push(m) });
        assert.equal(injection, '');
        assert.match(logs[0], /no registrations configured for platform "steam"/);
    });

    it('resolvePlatformRegistrationsByKey returns null registrations when empty', () => {
        assert.deepEqual(resolvePlatformRegistrationsByKey('steam', { config: { platforms: { steam: {} } } }), {
            platformKey: 'steam',
            registrations: null,
        });
    });

    it('defaults deployments to zip when none are declared', () => {
        const pkg = { config: { platforms: { steam: { registrations: {} } } } };
        assert.deepEqual(resolveDeploymentsForPlatform('steam', pkg), ['zip']);
    });

    it('resolves declared deployments for a platform', () => {
        const pkg = { config: { platforms: { web: { deployments: ['web-testing', 'web-prod'] } } } };
        assert.deepEqual(resolveDeploymentsForPlatform('web', pkg), ['web-testing', 'web-prod']);
    });

    it('falls back to zip for an unknown platform', () => {
        assert.deepEqual(resolveDeploymentsForPlatform('web', { config: { platforms: {} } }), ['zip']);
    });

    it('rejects invalid deployment entries', () => {
        const pkg = { config: { platforms: { web: { deployments: [''] } } } };
        assert.throws(() => resolveDeploymentsForPlatform('web', pkg), /non-empty strings/);
    });

    it('resolves build spec for multi-target steam platform', () => {
        const pkg = {
            config: {
                platforms: {
                    steam: {
                        packager: 'electron',
                        builder: ['win', 'mac', 'linux'],
                        steamworks: true,
                        deployments: ['zip', 'steam'],
                    },
                },
            },
        };

        assert.deepEqual(resolveBuildSpec('steam', pkg), {
            family: 'electron',
            targets: ['win', 'mac', 'linux'],
            builderTokens: ['win', 'mac', 'linux'],
            formatsByOs: { win: ['dir'], mac: ['dir'], linux: ['dir'] },
            platformKey: 'steam',
            steamworks: true,
            eos: false,
            socialLogin: false,
            webviewCapture: false,
            filePicker: false,
            nativePurchases: false,
            steamPayments: false,
            fileAssociations: [],
            electronPackaging: 'dir',
            deployments: ['zip', 'steam'],
        });
    });

    it('defaults epic targets to win/mac and sets eos', () => {
        const pkg = {
            config: {
                platforms: {
                    epic: {
                        packager: 'electron',
                        registrations: { auth: 'epic-auth' },
                        deployments: ['zip', 'epic'],
                    },
                    'epic-dev': {
                        packager: 'electron',
                    },
                },
            },
        };

        assert.deepEqual(resolveBuildSpec('epic', pkg), {
            family: 'electron',
            targets: ['win', 'mac'],
            builderTokens: ['win', 'mac'],
            formatsByOs: { win: ['dir'], mac: ['dir'] },
            platformKey: 'epic',
            steamworks: false,
            eos: true,
            socialLogin: false,
            webviewCapture: false,
            filePicker: false,
            nativePurchases: false,
            steamPayments: false,
            fileAssociations: [],
            electronPackaging: 'dir',
            deployments: ['zip', 'epic'],
        });
        assert.deepEqual(resolveBuildSpec('epic-dev', pkg).targets, ['win-dev', 'mac-dev']);
        assert.equal(resolveBuildSpec('epic-dev', pkg).eos, true);
        assert.equal(resolveBuildSpec('epic-dev', pkg).electronPackaging, 'dir');
    });

    it('shims deprecated electronPackaging installer to packed builder tokens', () => {
        const pkg = {
            config: {
                platforms: {
                    desktop: {
                        packager: 'electron',
                        builder: ['win', 'mac', 'linux'],
                        // deprecated: remove in Adaptfully v6
                        electronPackaging: 'installer',
                    },
                },
            },
        };
        const spec = resolveBuildSpec('desktop', pkg);
        assert.equal(spec.electronPackaging, 'installer');
        assert.deepEqual(spec.builderTokens, ['exe', 'dmg', 'tar.gz']);
        assert.deepEqual(spec.targets, ['win', 'mac', 'linux']);
        assert.deepEqual(spec.formatsByOs.win, ['portable']);
    });

    it('resolves pwa builder family with web packager', () => {
        const pkg = {
            config: {
                platforms: {
                    web: {
                        packager: 'web',
                        builder: 'pwa',
                        deployments: ['zip', 'web-prod'],
                    },
                },
            },
        };

        assert.equal(resolveFamilyFromTarget('pwa'), 'pwa');
        assert.equal(resolveFamily(['pwa'], 'web'), 'pwa');
        assert.deepEqual(resolveBuildSpec('web', pkg), {
            family: 'pwa',
            targets: ['pwa'],
            builderTokens: ['pwa'],
            formatsByOs: {},
            platformKey: 'web',
            steamworks: false,
            eos: false,
            socialLogin: false,
            webviewCapture: false,
            filePicker: false,
            nativePurchases: false,
            steamPayments: false,
            fileAssociations: [],
            electronPackaging: 'dir',
            deployments: ['zip', 'web-prod'],
        });
    });

    it('defaults web platform builder to web (not webapp)', () => {
        const pkg = {
            config: {
                platforms: {
                    web: {
                        packager: 'web',
                        deployments: ['zip'],
                    },
                },
            },
        };

        assert.equal(resolveFamilyFromTarget('web'), 'web');
        assert.equal(resolveFamily(['web'], 'web'), 'web');
        assert.deepEqual(resolveBuildSpec('web', pkg), {
            family: 'web',
            targets: ['web'],
            builderTokens: ['web'],
            formatsByOs: {},
            platformKey: 'web',
            steamworks: false,
            eos: false,
            socialLogin: false,
            webviewCapture: false,
            filePicker: false,
            nativePurchases: false,
            steamPayments: false,
            fileAssociations: [],
            electronPackaging: 'dir',
            deployments: ['zip'],
        });
    });

    it('maps deprecated webapp builder to web', () => {
        const pkg = {
            config: {
                platforms: {
                    web: {
                        packager: 'web',
                        builder: 'webapp',
                        deployments: ['zip'],
                    },
                },
            },
        };
        const spec = resolveBuildSpec('web', pkg);

        assert.equal(spec.family, 'web');
        assert.deepEqual(spec.targets, ['web']);
        assert.deepEqual(spec.builderTokens, ['web']);
        assert.equal(resolveFamilyFromTarget('webapp'), 'web');
        assert.equal(resolveFamily(['webapp'], 'web'), 'web');
    });

    it('resolves webos builder family with web packager', () => {
        const pkg = {
            config: {
                platforms: {
                    lgtv: {
                        packager: 'web',
                        builder: 'webos',
                        deployments: ['zip'],
                    },
                },
            },
        };

        assert.equal(resolveFamilyFromTarget('webos'), 'webos');
        assert.equal(resolveFamily(['webos'], 'web'), 'webos');
        assert.deepEqual(resolveBuildSpec('lgtv', pkg), {
            family: 'webos',
            targets: ['webos'],
            builderTokens: ['webos'],
            formatsByOs: {},
            platformKey: 'lgtv',
            steamworks: false,
            eos: false,
            socialLogin: false,
            webviewCapture: false,
            filePicker: false,
            nativePurchases: false,
            steamPayments: false,
            fileAssociations: [],
            electronPackaging: 'dir',
            deployments: ['zip'],
        });
    });

    it('defaults android/ios targets to capacitor family', () => {
        assert.equal(resolveFamilyFromTarget('android'), 'capacitor');
        assert.equal(resolveFamily(['android', 'ios']), 'capacitor');
        assert.equal(resolveFamily(['android'], 'capacitor'), 'capacitor');
        assert.throws(
            () => resolveFamily(['android'], 'cordova'),
            /Cordova\/PhoneGap is no longer supported/,
        );
    });

    it('resolves capacitor build spec with social-auth', () => {
        const pkg = {
            config: {
                platforms: {
                    android: {
                        packager: 'capacitor',
                        registrations: { auth: 'social-auth' },
                        socialLogin: {
                            providers: { google: true, apple: true },
                            google: { webClientId: 'web.apps.googleusercontent.com' },
                        },
                    },
                },
            },
        };

        assert.deepEqual(resolveBuildSpec('android', pkg), {
            family: 'capacitor',
            targets: ['android'],
            builderTokens: ['android'],
            formatsByOs: {},
            platformKey: 'android',
            steamworks: false,
            eos: false,
            socialLogin: true,
            webviewCapture: false,
            filePicker: false,
            nativePurchases: false,
            steamPayments: false,
            fileAssociations: [],
            electronPackaging: 'dir',
            deployments: ['zip'],
        });
    });

    it('resolves capacitor build spec with webview-capture', () => {
        const pkg = {
            config: {
                platforms: {
                    ios: {
                        packager: 'capacitor',
                        registrations: { capture: 'webview-capture' },
                    },
                },
            },
        };

        assert.deepEqual(resolveBuildSpec('ios', pkg), {
            family: 'capacitor',
            targets: ['ios'],
            builderTokens: ['ios'],
            formatsByOs: {},
            platformKey: 'ios',
            steamworks: false,
            eos: false,
            socialLogin: false,
            webviewCapture: true,
            filePicker: false,
            nativePurchases: false,
            steamPayments: false,
            fileAssociations: [],
            electronPackaging: 'dir',
            deployments: ['zip'],
        });
    });

    it('resolves capacitor build spec with capacitor-files', () => {
        const pkg = {
            config: {
                platforms: {
                    ios: {
                        packager: 'capacitor',
                        registrations: { files: 'capacitor-files' },
                    },
                },
            },
        };

        assert.deepEqual(resolveBuildSpec('ios', pkg), {
            family: 'capacitor',
            targets: ['ios'],
            builderTokens: ['ios'],
            formatsByOs: {},
            platformKey: 'ios',
            steamworks: false,
            eos: false,
            socialLogin: false,
            webviewCapture: false,
            filePicker: true,
            nativePurchases: false,
            steamPayments: false,
            fileAssociations: [],
            electronPackaging: 'dir',
            deployments: ['zip'],
        });
    });

    it('builds injection for payments plugins', () => {
        const paypal = buildAdaptfullyInjection({ payments: 'paypal-payments' });
        assert.match(paypal, /adaptfully\.register\('payments', adaptfully\.payments\.PayPal\(\)\)/);
        assert.match(paypal, /registerPaypalPayments/);

        const unlocked = buildAdaptfullyInjection({ payments: 'unlocked-payments' });
        assert.match(unlocked, /adaptfully\.payments\.Unlocked\(\)/);

        const stripe = buildAdaptfullyInjection({ payments: 'stripe-payments' });
        assert.match(stripe, /adaptfully\.payments\.Stripe\(\)/);

        const apple = buildAdaptfullyInjection({ payments: 'apple-payments' });
        assert.match(apple, /adaptfully\.payments\.Apple\(\)/);

        const google = buildAdaptfullyInjection({ payments: 'google-play-payments' });
        assert.match(google, /adaptfully\.payments\.GooglePlay\(\)/);

        const steam = buildAdaptfullyInjection({ payments: 'steam-payments' });
        assert.match(steam, /adaptfully\.payments\.Steam\(\)/);
    });

    it('sets nativePurchases when apple or google-play payments registered', () => {
        const ios = resolveBuildSpec('ios', {
            config: {
                platforms: {
                    ios: {
                        packager: 'capacitor',
                        registrations: { payments: 'apple-payments' },
                    },
                },
            },
        });
        assert.equal(ios.nativePurchases, true);
        assert.equal(ios.steamPayments, false);

        const android = resolveBuildSpec('android', {
            config: {
                platforms: {
                    android: {
                        packager: 'capacitor',
                        registrations: { payments: 'google-play-payments' },
                    },
                },
            },
        });
        assert.equal(android.nativePurchases, true);
    });

    it('enables steamworks when steam-payments is registered', () => {
        const spec = resolveBuildSpec('steam', {
            config: {
                platforms: {
                    steam: {
                        packager: 'electron',
                        builder: ['win'],
                        registrations: { payments: 'steam-payments' },
                    },
                },
            },
        });
        assert.equal(spec.steamPayments, true);
        assert.equal(spec.steamworks, true);
        assert.equal(spec.nativePurchases, false);
    });

    it('builds injection for social-auth plugin', () => {
        const injection = buildAdaptfullyInjection({ auth: 'social-auth' });
        assert.match(injection, /adaptfully\.register\('auth', adaptfully\.auth\.Social\)/);
        assert.match(injection, /registerSocialAuth/);
    });

    it('builds injection for capture plugins', () => {
        const webview = buildAdaptfullyInjection({ capture: 'webview-capture' });
        assert.match(webview, /adaptfully\.register\('capture', adaptfully\.capture\.Webview\(\)\)/);
        assert.match(webview, /registerWebviewCapture/);

        const electron = buildAdaptfullyInjection({ capture: 'electron-capture' });
        assert.match(electron, /adaptfully\.register\('capture', adaptfully\.capture\.Electron\(\)\)/);
        assert.match(electron, /registerElectronCapture/);

        const noop = buildAdaptfullyInjection({ capture: 'noop-capture' });
        assert.match(noop, /adaptfully\.register\('capture', adaptfully\.capture\.Noop\(\)\)/);
        assert.match(noop, /registerNoopCapture/);
    });

    it('builds injection for files plugins', () => {
        const web = buildAdaptfullyInjection({ files: 'web-files' });
        assert.match(web, /adaptfully\.register\('files', adaptfully\.files\.Web\(\)\)/);
        assert.match(web, /registerWebFiles/);

        const electron = buildAdaptfullyInjection({ files: 'electron-files' });
        assert.match(electron, /adaptfully\.register\('files', adaptfully\.files\.Electron\(\)\)/);
        assert.match(electron, /registerElectronFiles/);

        const capacitor = buildAdaptfullyInjection({ files: 'capacitor-files' });
        assert.match(capacitor, /adaptfully\.register\('files', adaptfully\.files\.Capacitor\(\)\)/);
        assert.match(capacitor, /registerCapacitorFiles/);

        const noop = buildAdaptfullyInjection({ files: 'noop-files' });
        assert.match(noop, /adaptfully\.register\('files', adaptfully\.files\.Noop\(\)\)/);
        assert.match(noop, /registerNoopFiles/);
    });

    it('resolves a deployment publish directory under assets/meta/deployments', () => {
        assert.equal(
            resolvePublishDir('web-prod'),
            path.join('assets/meta', 'deployments', 'web-prod'),
        );
    });

    it('resolves build signing credential dirs for capacitor ios-dev → ios', () => {
        const pkg = {
            config: {
                platforms: {
                    ios: { packager: 'capacitor', deployments: ['zip', 'ios'] },
                    'ios-dev': { packager: 'capacitor', builder: 'ios-dev', deployments: ['zip'] },
                    web: { packager: 'web', deployments: ['zip', 'web-prod'] },
                },
            },
        };
        const metaDir = path.join(tmpdir(), `adaptfully-creds-${Date.now()}`);
        const iosDir = path.join(metaDir, 'deployments', 'ios');
        mkdirSync(iosDir, { recursive: true });

        assert.deepEqual(
            resolveBuildCredentialDirs('ios-dev', pkg, metaDir),
            [path.resolve(iosDir)],
        );
        assert.deepEqual(
            resolveBuildCredentialDirs('web', pkg, metaDir),
            [],
        );

        rmSync(metaDir, { recursive: true, force: true });
    });
});
