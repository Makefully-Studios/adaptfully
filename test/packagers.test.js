import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
    buildElectronMain,
    CapacitorPackager,
    createPackagerForPlatform,
    ElectronPackager,
    normalizeSocialLoginConfig,
    resolvePlatformPackager,
    usesSocialAuth,
    usesEpicAuth,
    usesSteamAuth,
    validatePlatformPackager,
    validateSocialLoginConfig,
    WebPackager,
} from '../lib/node/packagers.js';
import { prebuildPlatform } from '../lib/node/prebuild.js';
describe('packagers', () => {
    it('defaults packager to web', () => {
        assert.equal(resolvePlatformPackager('web', { config: { platforms: { web: {} } } }), 'web');
        assert.equal(resolvePlatformPackager('steam', { config: { platforms: { steam: {} } } }), 'web');
    });

    it('reads packager from platform config', () => {
        const pkg = {
            config: {
                platforms: {
                    steam: { packager: 'electron' },
                },
            },
        };
        assert.equal(resolvePlatformPackager('steam', pkg), 'electron');
    });

    it('detects steam-auth in registrations', () => {
        assert.equal(usesSteamAuth({ auth: 'steam-auth' }), true);
        assert.equal(usesSteamAuth({ auth: 'google-auth' }), false);
    });

    it('detects epic-auth in registrations', () => {
        assert.equal(usesEpicAuth({ auth: 'epic-auth' }), true);
        assert.equal(usesEpicAuth({ auth: 'steam-auth' }), false);
    });

    it('detects social-auth in registrations', () => {
        assert.equal(usesSocialAuth({ auth: 'social-auth' }), true);
        assert.equal(usesSocialAuth({ auth: 'google-auth' }), false);
    });

    it('throws when steam-auth is used without electron packager', () => {
        assert.throws(
            () => validatePlatformPackager('steam', {
                config: {
                    platforms: {
                        steam: {
                            steamId: 719140,
                            registrations: { auth: 'steam-auth' },
                        },
                    },
                },
            }),
            /packager is "web"/,
        );
    });

    it('throws when epic-auth is used without electron packager', () => {
        assert.throws(
            () => validatePlatformPackager('epic', {
                config: {
                    platforms: {
                        epic: {
                            eosProductId: 'p',
                            eosSandboxId: 's',
                            eosDeploymentId: 'd',
                            eosClientId: 'c',
                            registrations: { auth: 'epic-auth' },
                        },
                    },
                },
            }),
            /packager is "web"/,
        );
    });

    it('throws when epic-auth is missing EOS ids', () => {
        assert.throws(
            () => validatePlatformPackager('epic', {
                config: {
                    platforms: {
                        epic: {
                            packager: 'electron',
                            registrations: { auth: 'epic-auth' },
                        },
                    },
                },
            }),
            /missing eosProductId, eosSandboxId, eosDeploymentId, eosClientId/,
        );
    });

    it('throws when social-auth is used without capacitor packager', () => {
        assert.throws(
            () => validatePlatformPackager('android', {
                config: {
                    platforms: {
                        android: {
                            registrations: { auth: 'social-auth' },
                            socialLogin: {
                                google: { webClientId: 'web.apps.googleusercontent.com' },
                            },
                        },
                    },
                },
            }),
            /packager is "web"/,
        );
    });

    it('throws when social-auth is used without socialLogin config', () => {
        assert.throws(
            () => validatePlatformPackager('android', {
                config: {
                    platforms: {
                        android: {
                            packager: 'capacitor',
                            registrations: { auth: 'social-auth' },
                        },
                    },
                },
            }),
            /socialLogin is not set/,
        );
    });

    it('throws when steam-auth is used without steamId', () => {
        assert.throws(
            () => validatePlatformPackager('steam', {
                config: {
                    platforms: {
                        steam: {
                            packager: 'electron',
                            registrations: { auth: 'steam-auth' },
                        },
                    },
                },
            }),
            /platforms\.steam\.steamId is not set/,
        );
    });

    it('composes electron main.js with optional steam sections', () => {
        const withoutSteam = buildElectronMain(false, '#1a1a2e');
        assert.match(withoutSteam, /BrowserWindow/);
        assert.match(withoutSteam, /backgroundColor: "#1a1a2e"/);
        assert.doesNotMatch(withoutSteam, /electronEnableSteamOverlay/);
        assert.doesNotMatch(withoutSteam, /preload\.js/);
        assert.match(withoutSteam, /requestSingleInstanceLock/);
        assert.match(withoutSteam, /open-file/);
        assert.match(withoutSteam, /adaptfully:open-files/);

        const withSteam = buildElectronMain(true, '#1a1a2e');
        assert.match(withSteam, /electronEnableSteamOverlay/);
        assert.match(withSteam, /preload: path\.join\(__dirname, 'preload\.js'\)/);
        assert.match(withSteam, /sandbox: false/);
        assert.doesNotMatch(withoutSteam, /sandbox: false/);
        assert.match(withoutSteam, /sandbox: true/);
        assert.match(withSteam, /url\.startsWith\('file:'\)/);
    });

    it('collects used standard plugins across targeted platforms', () => {
        const pkg = {
            config: {
                platforms: {
                    ios: {
                        packager: 'capacitor',
                        registrations: { auth: 'dev-auth', save: 'localStorage' },
                    },
                    android: {
                        packager: 'capacitor',
                        registrations: { auth: 'google-auth' },
                    },
                },
            },
        };

        const packager = new CapacitorPackager(pkg, { platformKey: 'ios' });
        assert.deepEqual([...packager.collectUsedPlugins()].sort(), [
            'dev-auth',
            'google-auth',
            'localStorage',
        ]);
        assert.equal(packager.usesPlugin('dev-auth'), true);
        assert.equal(packager.usesPlugin('steam-auth'), false);
    });

    it('rejects cordova packager', () => {
        assert.throws(
            () => createPackagerForPlatform('android', {
                config: {
                    platforms: {
                        android: { packager: 'cordova' },
                    },
                },
            }),
            /Invalid packager "cordova"/,
        );
    });

    it('detects steam-auth on the active platform for electron', () => {
        const pkg = {
            config: {
                platforms: {
                    steam: {
                        packager: 'electron',
                        steamId: 719140,
                        registrations: { auth: 'steam-auth' },
                    },
                },
            },
        };

        const packager = createPackagerForPlatform('steam', pkg);
        assert.ok(packager instanceof ElectronPackager);
        assert.equal(packager.usesPlugin('steam-auth'), true);
        packager.validate();
    });

    it('detects social-auth on the active platform for capacitor', () => {
        const pkg = {
            config: {
                platforms: {
                    android: {
                        packager: 'capacitor',
                        registrations: { auth: 'social-auth' },
                        socialLogin: {
                            providers: { google: true, apple: false },
                            google: { webClientId: 'web.apps.googleusercontent.com' },
                        },
                    },
                },
            },
        };

        const packager = createPackagerForPlatform('android', pkg);
        assert.ok(packager instanceof CapacitorPackager);
        assert.equal(packager.usesPlugin('social-auth'), true);
        packager.validate();
    });

    it('defaults web packager platforms to web, uwp, pwa, webos, and lgtv', () => {
        const packager = new WebPackager({});
        assert.deepEqual(packager.platforms, ['web', 'uwp', 'pwa', 'webos', 'lgtv']);
    });
});

describe('prebuild packager templates', () => {
    it('writes main.js for electron platforms', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adaptfully-electron-'));
        const deploy = path.join(tmp, 'deploy');
        const outputRoot = path.join(tmp, 'output');
        fs.mkdirSync(deploy, { recursive: true });
        fs.writeFileSync(path.join(deploy, 'index.html'), '<html><head><!-- adaptfully --><!-- /adaptfully --></head><body></body></html>');

        const pkg = {
            config: {
                themeColor: '#1a1a2e',
                platforms: {
                    desktop: {
                        packager: 'electron',
                        registrations: { auth: 'dev-auth' },
                    },
                },
                outputFolder: outputRoot,
            },
        };

        const dest = prebuildPlatform(deploy, 'desktop', pkg, { log: () => {} });
        const mainPath = path.join(dest, 'main.js');
        assert.ok(fs.existsSync(mainPath));
        const main = fs.readFileSync(mainPath, 'utf8');
        assert.match(main, /BrowserWindow/);
        assert.match(main, /backgroundColor: "#1a1a2e"/);
        assert.doesNotMatch(main, /adaptfully-steam-init/);
        assert.doesNotMatch(main, /preload\.js/);
    });

    it('writes main.js and preload.js with steamworks for steam-auth', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adaptfully-steam-'));
        const deploy = path.join(tmp, 'deploy');
        const outputRoot = path.join(tmp, 'output');
        fs.mkdirSync(deploy, { recursive: true });
        fs.writeFileSync(path.join(deploy, 'index.html'), '<html><head><!-- adaptfully --><!-- /adaptfully --></head><body></body></html>');

        const pkg = {
            config: {
                platforms: {
                    steam: {
                        packager: 'electron',
                        steamId: 719140,
                        registrations: { auth: 'steam-auth' },
                    },
                },
                outputFolder: outputRoot,
            },
        };

        const dest = prebuildPlatform(deploy, 'steam', pkg, { log: () => {} });
        const main = fs.readFileSync(path.join(dest, 'main.js'), 'utf8');
        const preload = fs.readFileSync(path.join(dest, 'preload.js'), 'utf8');

        assert.match(main, /electronEnableSteamOverlay/);
        assert.match(main, /preload: path\.join\(__dirname, 'preload\.js'\)/);
        assert.doesNotMatch(main, /adaptfully:capture-page/);
        assert.match(preload, /steamworks\.js.*init\(719140\)/s);
        assert.match(preload, /__ADAPTFULLY_STEAMWORKS__/);
        assert.doesNotMatch(preload, /__ADAPTFULLY_CAPTURE__/);
    });

    it('writes main.js, preload.js, and eos-bridge.cjs for epic-auth', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adaptfully-epic-'));
        const deploy = path.join(tmp, 'deploy');
        const outputRoot = path.join(tmp, 'output');
        fs.mkdirSync(deploy, { recursive: true });
        fs.writeFileSync(path.join(deploy, 'index.html'), '<html><head><!-- adaptfully --><!-- /adaptfully --></head><body></body></html>');

        const pkg = {
            config: {
                platforms: {
                    epic: {
                        packager: 'electron',
                        eos: true,
                        eosProductId: 'prod',
                        eosSandboxId: 'sandbox',
                        eosDeploymentId: 'deploy',
                        eosClientId: 'eos-client',
                        registrations: { auth: 'epic-auth' },
                    },
                },
                outputFolder: outputRoot,
            },
        };

        const dest = prebuildPlatform(deploy, 'epic', pkg, { log: () => {} });
        const main = fs.readFileSync(path.join(dest, 'main.js'), 'utf8');
        const preload = fs.readFileSync(path.join(dest, 'preload.js'), 'utf8');

        assert.equal(fs.existsSync(path.join(dest, 'eos-bridge.cjs')), true);
        assert.match(main, /eos-bridge\.cjs/);
        assert.match(main, /sandbox: false/);
        assert.match(main, /"productId":"prod"/);
        assert.doesNotMatch(main, /electronEnableSteamOverlay/);
        assert.match(preload, /__ADAPTFULLY_EOS__/);
        assert.match(preload, /adaptfully:eos-login/);
        assert.doesNotMatch(preload, /__ADAPTFULLY_STEAMWORKS__/);
    });

    it('writes capture IPC in main.js and preload for electron-capture', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adaptfully-capture-'));
        const deploy = path.join(tmp, 'deploy');
        const outputRoot = path.join(tmp, 'output');
        fs.mkdirSync(deploy, { recursive: true });
        fs.writeFileSync(path.join(deploy, 'index.html'), '<html><head><!-- adaptfully --><!-- /adaptfully --></head><body></body></html>');

        const pkg = {
            config: {
                platforms: {
                    desktop: {
                        packager: 'electron',
                        registrations: { capture: 'electron-capture' },
                    },
                },
                outputFolder: outputRoot,
            },
        };

        const dest = prebuildPlatform(deploy, 'desktop', pkg, { log: () => {} });
        const main = fs.readFileSync(path.join(dest, 'main.js'), 'utf8');
        const preload = fs.readFileSync(path.join(dest, 'preload.js'), 'utf8');

        assert.match(main, /ipcMain/);
        assert.match(main, /adaptfully:capture-page/);
        assert.match(main, /capturePage/);
        assert.match(main, /preload: path\.join\(__dirname, 'preload\.js'\)/);
        assert.match(main, /sandbox: true/);
        assert.doesNotMatch(main, /electronEnableSteamOverlay/);
        assert.match(preload, /__ADAPTFULLY_CAPTURE__/);
        assert.match(preload, /ipcRenderer\.invoke\('adaptfully:capture-page'\)/);
        assert.doesNotMatch(preload, /__ADAPTFULLY_STEAMWORKS__/);
    });

    it('merges steam-auth and electron-capture into one preload', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adaptfully-steam-capture-'));
        const deploy = path.join(tmp, 'deploy');
        const outputRoot = path.join(tmp, 'output');
        fs.mkdirSync(deploy, { recursive: true });
        fs.writeFileSync(path.join(deploy, 'index.html'), '<html><head><!-- adaptfully --><!-- /adaptfully --></head><body></body></html>');

        const pkg = {
            config: {
                platforms: {
                    steam: {
                        packager: 'electron',
                        steamId: 719140,
                        registrations: {
                            auth: 'steam-auth',
                            capture: 'electron-capture',
                        },
                    },
                },
                outputFolder: outputRoot,
            },
        };

        const dest = prebuildPlatform(deploy, 'steam', pkg, { log: () => {} });
        const main = fs.readFileSync(path.join(dest, 'main.js'), 'utf8');
        const preload = fs.readFileSync(path.join(dest, 'preload.js'), 'utf8');

        assert.match(main, /electronEnableSteamOverlay/);
        assert.match(main, /adaptfully:capture-page/);
        assert.match(main, /sandbox: false/);
        assert.match(preload, /__ADAPTFULLY_STEAMWORKS__/);
        assert.match(preload, /__ADAPTFULLY_CAPTURE__/);
    });

    it('writes files IPC in main.js and preload for electron-files', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adaptfully-files-'));
        const deploy = path.join(tmp, 'deploy');
        const outputRoot = path.join(tmp, 'output');
        fs.mkdirSync(deploy, { recursive: true });
        fs.writeFileSync(path.join(deploy, 'index.html'), '<html><head><!-- adaptfully --><!-- /adaptfully --></head><body></body></html>');

        const pkg = {
            config: {
                platforms: {
                    desktop: {
                        packager: 'electron',
                        registrations: { files: 'electron-files' },
                    },
                },
                outputFolder: outputRoot,
            },
        };

        const dest = prebuildPlatform(deploy, 'desktop', pkg, { log: () => {} });
        const main = fs.readFileSync(path.join(dest, 'main.js'), 'utf8');
        const preload = fs.readFileSync(path.join(dest, 'preload.js'), 'utf8');

        assert.match(main, /dialog/);
        assert.match(main, /ipcMain/);
        assert.match(main, /adaptfully:files-open/);
        assert.match(main, /adaptfully:files-save/);
        assert.match(main, /showOpenDialog/);
        assert.match(main, /showSaveDialog/);
        assert.match(main, /sandbox: true/);
        assert.match(preload, /__ADAPTFULLY_FILES__/);
        assert.match(preload, /adaptfully:files-open/);
        assert.match(preload, /adaptfully:files-save/);
    });

    it('merges electron-files with electron-capture into one preload', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adaptfully-files-capture-'));
        const deploy = path.join(tmp, 'deploy');
        const outputRoot = path.join(tmp, 'output');
        fs.mkdirSync(deploy, { recursive: true });
        fs.writeFileSync(path.join(deploy, 'index.html'), '<html><head><!-- adaptfully --><!-- /adaptfully --></head><body></body></html>');

        const pkg = {
            config: {
                platforms: {
                    desktop: {
                        packager: 'electron',
                        registrations: {
                            capture: 'electron-capture',
                            files: 'electron-files',
                        },
                    },
                },
                outputFolder: outputRoot,
            },
        };

        const dest = prebuildPlatform(deploy, 'desktop', pkg, { log: () => {} });
        const main = fs.readFileSync(path.join(dest, 'main.js'), 'utf8');
        const preload = fs.readFileSync(path.join(dest, 'preload.js'), 'utf8');

        assert.match(main, /adaptfully:capture-page/);
        assert.match(main, /adaptfully:files-open/);
        assert.match(preload, /__ADAPTFULLY_CAPTURE__/);
        assert.match(preload, /__ADAPTFULLY_FILES__/);
    });

    it('rejects webview-capture on non-capacitor packager', () => {
        const pkg = {
            config: {
                platforms: {
                    web: {
                        packager: 'web',
                        registrations: { capture: 'webview-capture' },
                    },
                },
            },
        };
        assert.throws(
            () => createPackagerForPlatform('web', pkg).validate(),
            /webview-capture.*capacitor/,
        );
    });

    it('rejects electron-capture on non-electron packager', () => {
        const pkg = {
            config: {
                platforms: {
                    ios: {
                        packager: 'capacitor',
                        registrations: { capture: 'electron-capture' },
                    },
                },
            },
        };
        assert.throws(
            () => createPackagerForPlatform('ios', pkg).validate(),
            /electron-capture.*electron/,
        );
    });

    it('rejects electron-files on non-electron packager', () => {
        const pkg = {
            config: {
                platforms: {
                    ios: {
                        packager: 'capacitor',
                        registrations: { files: 'electron-files' },
                    },
                },
            },
        };
        assert.throws(
            () => createPackagerForPlatform('ios', pkg).validate(),
            /electron-files.*electron/,
        );
    });

    it('rejects capacitor-files on non-capacitor packager', () => {
        const pkg = {
            config: {
                platforms: {
                    web: {
                        packager: 'web',
                        registrations: { files: 'capacitor-files' },
                    },
                },
            },
        };
        assert.throws(
            () => createPackagerForPlatform('web', pkg).validate(),
            /capacitor-files.*capacitor/,
        );
    });

    it('does not write main.js for web packager', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adaptfully-web-'));
        const deploy = path.join(tmp, 'deploy');
        const outputRoot = path.join(tmp, 'output');
        fs.mkdirSync(deploy, { recursive: true });
        fs.writeFileSync(path.join(deploy, 'index.html'), '<html><head><!-- adaptfully --><!-- /adaptfully --></head><body></body></html>');

        const pkg = {
            config: {
                platforms: {
                    web: {
                        registrations: { auth: 'dev-auth' },
                    },
                },
                outputFolder: outputRoot,
            },
        };

        const dest = prebuildPlatform(deploy, 'web', pkg, { log: () => {} });
        assert.ok(!fs.existsSync(path.join(dest, 'main.js')));
    });

    it('writes game-config.js for web and pwa platform prebuilds', () => {
        for (const platformKey of ['web', 'pwa']) {
            const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `adaptfully-${platformKey}-`));
            const deploy = path.join(tmp, 'deploy');
            const outputRoot = path.join(tmp, 'output');
            fs.mkdirSync(deploy, { recursive: true });
            fs.writeFileSync(
                path.join(deploy, 'index.html'),
                '<html><head><!-- adaptfully --><!-- /adaptfully --></head><body></body></html>',
            );

            const pkg = {
                name: 'sample-game',
                version: '8.4.7',
                config: {
                    title: 'Sample Game',
                    platforms: {
                        [platformKey]: {
                            registrations: { auth: 'dev-auth' },
                        },
                    },
                    outputFolder: outputRoot,
                },
            };

            const dest = prebuildPlatform(deploy, platformKey, pkg, { log: () => {} });
            const html = fs.readFileSync(path.join(dest, 'index.html'), 'utf8');
            const gameConfig = fs.readFileSync(path.join(dest, 'game-config.js'), 'utf8');

            assert.match(html, /<script src="game-config\.js"><\/script>/);
            assert.match(gameConfig, new RegExp(`"platform": "${platformKey}"`));
            assert.match(gameConfig, /"version": "8\.4\.7"/);
        }
    });

    it('writes game-config.js and HTML extras for capacitor packager', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adaptfully-capacitor-basic-'));
        const deploy = path.join(tmp, 'deploy');
        const outputRoot = path.join(tmp, 'output');
        fs.mkdirSync(deploy, { recursive: true });
        fs.writeFileSync(
            path.join(deploy, 'index.html'),
            '<html><head><!-- adaptfully --><!-- /adaptfully --></head><body></body></html>',
        );

        const pkg = {
            name: 'sample-game',
            version: '1.0.0',
            config: {
                title: 'Sample Game',
                platforms: {
                    android: {
                        packager: 'capacitor',
                        registrations: { auth: 'dev-auth' },
                    },
                },
                outputFolder: outputRoot,
            },
        };

        const dest = prebuildPlatform(deploy, 'android', pkg, { log: () => {} });
        const html = fs.readFileSync(path.join(dest, 'index.html'), 'utf8');
        const gameConfig = fs.readFileSync(path.join(dest, 'game-config.js'), 'utf8');

        assert.match(html, /<script src="game-config\.js"><\/script>/);
        assert.match(html, /Content-Security-Policy/);
        assert.match(gameConfig, /"platform": "android"/);
    });

    it('writes social-login-config.js and HTML extras for capacitor social-auth', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adaptfully-capacitor-'));
        const deploy = path.join(tmp, 'deploy');
        const outputRoot = path.join(tmp, 'output');
        fs.mkdirSync(deploy, { recursive: true });
        fs.writeFileSync(
            path.join(deploy, 'index.html'),
            '<html><head><!-- adaptfully --><!-- /adaptfully --></head><body></body></html>',
        );

        const pkg = {
            name: 'sample-game',
            version: '1.0.0',
            config: {
                title: 'Sample Game',
                platforms: {
                    android: {
                        packager: 'capacitor',
                        registrations: { auth: 'social-auth' },
                        socialLogin: {
                            providers: { google: true, apple: false },
                            google: { webClientId: 'web.apps.googleusercontent.com' },
                        },
                    },
                },
                outputFolder: outputRoot,
            },
        };

        const dest = prebuildPlatform(deploy, 'android', pkg, { log: () => {} });
        const html = fs.readFileSync(path.join(dest, 'index.html'), 'utf8');
        const socialConfig = fs.readFileSync(path.join(dest, 'social-login-config.js'), 'utf8');
        const gameConfig = fs.readFileSync(path.join(dest, 'game-config.js'), 'utf8');

        assert.match(html, /<script src="social-login-config\.js"><\/script>/);
        assert.match(html, /<script src="game-config\.js"><\/script>/);
        assert.match(html, /Content-Security-Policy/);
        assert.match(socialConfig, /__ADAPTFULLY_SOCIAL_LOGIN__/);
        assert.match(socialConfig, /web\.apps\.googleusercontent\.com/);
        assert.match(gameConfig, /"platform": "android"/);
    });

    it('places CSP meta in head when adaptfully marker is in body', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adaptfully-cap-body-'));
        const deploy = path.join(tmp, 'deploy');
        const outputRoot = path.join(tmp, 'output');
        fs.mkdirSync(deploy, { recursive: true });
        fs.writeFileSync(
            path.join(deploy, 'index.html'),
            [
                '<html><head><title>Game</title></head>',
                '<body><!-- adaptfully --><!-- /adaptfully --></body></html>',
            ].join(''),
        );

        const pkg = {
            name: 'sample-game',
            version: '1.0.0',
            config: {
                title: 'Sample Game',
                platforms: {
                    android: {
                        packager: 'capacitor',
                        registrations: { auth: 'social-auth' },
                        socialLogin: {
                            providers: { google: true, apple: false },
                            google: { webClientId: 'web.apps.googleusercontent.com' },
                        },
                    },
                },
                outputFolder: outputRoot,
            },
        };

        const dest = prebuildPlatform(deploy, 'android', pkg, { log: () => {} });
        const html = fs.readFileSync(path.join(dest, 'index.html'), 'utf8');
        const headEnd = html.indexOf('</head>');
        const bodyStart = html.indexOf('<body>');

        assert.ok(headEnd > 0 && bodyStart > headEnd);
        assert.match(html, /Content-Security-Policy/);
        assert.ok(html.indexOf('Content-Security-Policy') < headEnd);
        assert.match(html, /<script src="social-login-config\.js"><\/script>/);
        assert.ok(html.indexOf('social-login-config.js') > bodyStart);
    });

    it('writes game-config.js for uwp platform prebuild', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adaptfully-uwp-'));
        const deploy = path.join(tmp, 'deploy');
        const outputRoot = path.join(tmp, 'output');
        fs.mkdirSync(deploy, { recursive: true });
        fs.writeFileSync(path.join(deploy, 'index.html'), '<html><head></head><body></body></html>');

        const pkg = {
            name: 'sample-game',
            version: '1.0.0',
            config: {
                title: 'Sample Game',
                platforms: {
                    uwp: {},
                },
                outputFolder: outputRoot,
            },
        };

        const dest = prebuildPlatform(deploy, 'uwp', pkg, { log: () => {} });
        const html = fs.readFileSync(path.join(dest, 'index.html'), 'utf8');
        const gameConfig = fs.readFileSync(path.join(dest, 'game-config.js'), 'utf8');

        assert.match(html, /<script src="game-config\.js"><\/script>/);
        assert.match(gameConfig, /"platform": "ms"/);
        assert.match(gameConfig, /"version": "1\.0\.0"/);
    });

    it('allows Apple-only iOS socialLogin without Google webClientId', () => {
        assert.doesNotThrow(() => validatePlatformPackager('ios', {
            name: 'sample-game',
            config: {
                packageName: 'com.example.game',
                platforms: {
                    ios: {
                        packager: 'capacitor',
                        registrations: { auth: 'social-auth' },
                        socialLogin: {
                            providers: { google: false, apple: true },
                        },
                    },
                },
            },
        }));

        const normalized = normalizeSocialLoginConfig(
            { providers: { google: false, apple: true } },
            'ios',
            { packageName: 'com.example.game' },
        );
        assert.equal(normalized.providers.google, false);
        assert.equal(normalized.providers.apple, true);
        assert.equal(normalized.defaultProvider, 'apple');
        assert.equal(normalized.apple.clientId, 'com.example.game');
        assert.doesNotThrow(() => validateSocialLoginConfig(normalized));
    });

    it('still requires Google webClientId when Google is enabled', () => {
        assert.throws(
            () => validateSocialLoginConfig(normalizeSocialLoginConfig(
                { providers: { google: true, apple: false } },
                'android',
            )),
            /webClientId/,
        );
    });
});
