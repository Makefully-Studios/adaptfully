import fs from 'node:fs';
import path from 'node:path';

/**
 * @param {string} relativePath
 * @returns {string | null}
 */
function htmSiblingRelative(relativePath) {
    if (!relativePath.toLowerCase().endsWith('.html')) {
        return null;
    }
    return `${relativePath.slice(0, -5)}.htm`;
}

/**
 * @param {string} rootDir
 * @param {string} relativePath
 * @returns {string | null}
 */
export function findHtmSibling(rootDir, relativePath) {
    const sibling = htmSiblingRelative(relativePath);
    if (!sibling) {
        return null;
    }
    return fs.existsSync(path.join(rootDir, sibling)) ? sibling : null;
}

/**
 * @param {string} rootDir
 * @param {string} relativePath
 * @param {{ role?: 'htmlInjections' | 'archive' | 'electron' }} [options]
 * @returns {Error}
 */
export function missingHtmlEntryError(rootDir, relativePath, options = {}) {
    const role = options.role ?? 'htmlInjections';
    const sibling = findHtmSibling(rootDir, relativePath);
    const lines = [];

    if (role === 'archive') {
        lines.push(`deploy entry HTML not found for archive: ${relativePath}`);
    } else if (role === 'electron') {
        lines.push(`Electron entry HTML not found: ${relativePath}`);
    } else {
        lines.push(`htmlInjections file not found in deploy output: ${relativePath}`);
    }

    if (sibling) {
        if (role === 'electron') {
            lines.push(
                `Found ${sibling} instead — rename it to ${relativePath} (Electron loads ${relativePath}).`,
            );
        } else if (role === 'archive') {
            lines.push(
                `Found ${sibling} instead — rename it to ${relativePath} before packaging.`,
            );
        } else {
            lines.push(
                `Found ${sibling} instead — rename it to ${relativePath}, or set config.htmlInjections to include "${sibling}".`,
            );
        }
    } else if (role === 'htmlInjections') {
        lines.push(
            `Add ${relativePath} to the deploy folder, or set config.htmlInjections to the HTML entry file(s) that exist.`,
        );
    }

    return new Error(lines.join('\n'));
}

/**
 * @param {string} rootDir
 * @param {string} relativePath
 * @param {{ role?: 'htmlInjections' | 'archive' | 'electron' }} [options]
 * @returns {string} Absolute path to the existing file
 */
export function assertHtmlEntryExists(rootDir, relativePath, options = {}) {
    const absolutePath = path.join(rootDir, relativePath);
    if (!fs.existsSync(absolutePath)) {
        throw missingHtmlEntryError(rootDir, relativePath, options);
    }
    return absolutePath;
}
