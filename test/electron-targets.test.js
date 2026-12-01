import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    applyElectronPackagingShim,
    normalizeElectronBuilderTokens,
    resolveElectronTargets,
    electronFormatFileName,
    electronPackagingDeprecationMessage,
} from '../lib/node/electron-targets.js';

describe('electron-targets', () => {
    it('maps unpacked and packed tokens', () => {
        assert.deepEqual(
            normalizeElectronBuilderTokens(['win', 'mac', 'linux']).formatsByOs,
            { win: ['dir'], mac: ['dir'], linux: ['dir'] },
        );
        const packed = normalizeElectronBuilderTokens(['exe', 'nsis', 'dmg']);
        assert.deepEqual(packed.peerTargets, ['win', 'mac']);
        assert.deepEqual(packed.formatsByOs.win.sort(), ['nsis', 'portable'].sort());
    });

    it('warns and rewrites deprecated electronPackaging installer', () => {
        const warnings = [];
        const shimmed = applyElectronPackagingShim(
            ['win', 'mac', 'linux'],
            'installer',
            { warn: (message) => warnings.push(message), removalVersion: 'v6' },
        );
        assert.deepEqual(shimmed, ['exe', 'dmg', 'tar.gz']);
        assert.match(warnings[0], /Adaptfully v6/);
        assert.match(electronPackagingDeprecationMessage('v6'), /deprecated/);

        const resolved = resolveElectronTargets(['win'], 'installer', {
            warn: () => {},
        });
        assert.deepEqual(resolved.formatsByOs.win, ['portable']);
    });

    it('names installer artifacts', () => {
        assert.equal(electronFormatFileName('nsis', 'App'), 'App-Setup.exe');
        assert.equal(electronFormatFileName('msi', 'App'), 'App.msi');
    });
});
