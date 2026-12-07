import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
    assertHtmlEntryExists,
    findHtmSibling,
    missingHtmlEntryError,
} from '../lib/node/html-entry.js';
import { prebuildPlatform } from '../lib/node/prebuild.js';
import { createSourceArchive } from '../lib/node/archive.js';

describe('html-entry', () => {
    it('finds an .htm sibling for a missing .html path', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adaptfully-html-entry-'));
        fs.writeFileSync(path.join(tmp, 'index.htm'), '<html></html>');

        assert.equal(findHtmSibling(tmp, 'index.html'), 'index.htm');
        assert.equal(findHtmSibling(tmp, 'missing.html'), null);
    });

    it('hints at index.htm and htmlInjections when index.html is missing', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adaptfully-html-entry-'));
        fs.writeFileSync(path.join(tmp, 'index.htm'), '<html></html>');

        const err = missingHtmlEntryError(tmp, 'index.html');
        assert.match(err.message, /htmlInjections file not found/);
        assert.match(err.message, /Found index\.htm instead/);
        assert.match(err.message, /config\.htmlInjections/);
    });

    it('uses electron-specific rename guidance', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adaptfully-html-entry-'));
        fs.writeFileSync(path.join(tmp, 'index.htm'), '<html></html>');

        const err = missingHtmlEntryError(tmp, 'index.html', { role: 'electron' });
        assert.match(err.message, /Electron entry HTML not found/);
        assert.match(err.message, /Electron loads index\.html/);
        assert.doesNotMatch(err.message, /htmlInjections/);
    });

    it('assertHtmlEntryExists throws the actionable error', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adaptfully-html-entry-'));
        fs.writeFileSync(path.join(tmp, 'index.htm'), '<html></html>');

        assert.throws(
            () => assertHtmlEntryExists(tmp, 'index.html'),
            /Found index\.htm instead/,
        );
    });

    it('prebuild fails with .htm hint when default index.html is missing', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adaptfully-prebuild-htm-'));
        const deploy = path.join(tmp, 'deploy');
        const outputRoot = path.join(tmp, 'output');
        fs.mkdirSync(deploy, { recursive: true });
        fs.writeFileSync(path.join(deploy, 'index.htm'), '<html><body><!-- adaptfully --><!-- /adaptfully --></body></html>');

        assert.throws(
            () => prebuildPlatform(deploy, 'web', {
                config: {
                    platforms: { web: { registrations: { auth: 'dev-auth' } } },
                    outputFolder: outputRoot,
                },
            }, { log: () => {} }),
            /Found index\.htm instead/,
        );
    });

    it('electron prebuild requires index.html even when htmlInjections lists index.htm', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adaptfully-electron-htm-'));
        const deploy = path.join(tmp, 'deploy');
        const outputRoot = path.join(tmp, 'output');
        fs.mkdirSync(deploy, { recursive: true });
        fs.writeFileSync(path.join(deploy, 'index.htm'), '<html><body><!-- adaptfully --><!-- /adaptfully --></body></html>');

        assert.throws(
            () => prebuildPlatform(deploy, 'desktop', {
                config: {
                    htmlInjections: ['index.htm'],
                    platforms: {
                        desktop: {
                            packager: 'electron',
                            registrations: { auth: 'dev-auth' },
                        },
                    },
                    outputFolder: outputRoot,
                },
            }, { log: () => {} }),
            /Electron entry HTML not found: index\.html/,
        );
    });

    it('archive fails with .htm hint when index.html is missing', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adaptfully-archive-htm-'));
        const deploy = path.join(tmp, 'deploy');
        fs.mkdirSync(deploy, { recursive: true });
        fs.writeFileSync(path.join(deploy, 'index.htm'), '<html></html>');

        assert.throws(
            () => createSourceArchive(deploy, '{"name":"t"}', { log: () => {} }),
            /Found index\.htm instead/,
        );
    });
});
