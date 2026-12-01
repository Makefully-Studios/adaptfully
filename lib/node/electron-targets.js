/**
 * Electron builder token normalization.
 *
 * Canonical model: builder tokens select the export.
 * - Unpacked: win | mac | linux | *-dev
 * - Packed: exe | portable | nsis | msi | dmg | tar.gz | AppImage
 *
 * `electronPackaging` is deprecated (shim only). Remove in Adaptfully v6.
 */

/** @typedef {'dir' | 'portable' | 'nsis' | 'msi' | 'dmg' | 'tar.gz' | 'AppImage'} ElectronFormat */

export const ELECTRON_OS_TOKENS = new Set([
    'win', 'win-dev', 'mac', 'mac-dev', 'linux', 'linux-dev',
]);

/** @type {Record<string, { os: 'win' | 'mac' | 'linux', format: ElectronFormat }>} */
export const ELECTRON_PACKED_TOKENS = {
    exe: { os: 'win', format: 'portable' },
    portable: { os: 'win', format: 'portable' },
    nsis: { os: 'win', format: 'nsis' },
    msi: { os: 'win', format: 'msi' },
    dmg: { os: 'mac', format: 'dmg' },
    'tar.gz': { os: 'linux', format: 'tar.gz' },
    AppImage: { os: 'linux', format: 'AppImage' },
};

export const ELECTRON_TARGETS = new Set([
    ...ELECTRON_OS_TOKENS,
    ...Object.keys(ELECTRON_PACKED_TOKENS),
]);

const INSTALLER_OS_REWRITE = {
    win: 'exe',
    mac: 'dmg',
    linux: 'tar.gz',
};

/**
 * @param {string} [removalVersion='v6']
 * @returns {string}
 */
export function electronPackagingDeprecationMessage(removalVersion = 'v6') {
    return (
        `electronPackaging is deprecated and will be removed in Adaptfully ${removalVersion}. `
        + 'Use builder tokens instead (exe/nsis/msi/dmg/tar.gz/AppImage for packed; '
        + 'win/mac/linux for unpacked).'
    );
}

/**
 * @param {unknown} electronPackaging
 * @param {{ warn?: (message: string) => void, removalVersion?: string }} [options]
 */
export function warnElectronPackagingDeprecated(electronPackaging, options = {}) {
    if (electronPackaging == null || electronPackaging === '') {
        return;
    }

    const warn = options.warn || console.warn;
    warn(electronPackagingDeprecationMessage(options.removalVersion || 'v6'));
}

/**
 * Deprecated shim: electronPackaging "installer" rewrites OS aliases to packed defaults.
 * Remove in Adaptfully v6.
 *
 * @param {string[]} tokens
 * @param {unknown} electronPackaging
 * @param {{ warn?: (message: string) => void, removalVersion?: string }} [options]
 * @returns {string[]}
 */
export function applyElectronPackagingShim(tokens, electronPackaging, options = {}) {
    if (electronPackaging == null || electronPackaging === '') {
        return [...tokens];
    }

    warnElectronPackagingDeprecated(electronPackaging, options);

    if (electronPackaging !== 'installer') {
        return [...tokens];
    }

    return tokens.map((token) => INSTALLER_OS_REWRITE[token] || token);
}

/**
 * @param {string} token
 * @returns {{ os: 'win' | 'mac' | 'linux', format: ElectronFormat, peerHint: string } | null}
 */
export function describeElectronToken(token) {
    if (ELECTRON_PACKED_TOKENS[token]) {
        const { os, format } = ELECTRON_PACKED_TOKENS[token];
        return { os, format, peerHint: os };
    }

    if (!ELECTRON_OS_TOKENS.has(token)) {
        return null;
    }

    const isDev = token.endsWith('-dev');
    const os = /** @type {'win' | 'mac' | 'linux'} */ (isDev ? token.slice(0, -4) : token);
    return { os, format: 'dir', peerHint: token };
}

/**
 * @param {string[]} tokens
 * @returns {{
 *   builderTokens: string[],
 *   peerTargets: string[],
 *   formatsByOs: Record<string, ElectronFormat[]>,
 * }}
 */
export function normalizeElectronBuilderTokens(tokens) {
    /** @type {Map<string, { formats: Set<ElectronFormat>, wantsDevPeer: boolean, wantsProdPeer: boolean }>} */
    const byOs = new Map();
    /** @type {string[]} */
    const builderTokens = [];
    const seenToken = new Set();

    for (const raw of tokens) {
        const token = String(raw || '').trim();
        if (!token) {
            continue;
        }

        const described = describeElectronToken(token);
        if (!described) {
            throw new Error(
                `Unknown Electron builder token "${token}". `
                + `Use win/mac/linux (unpacked) or exe/portable/nsis/msi/dmg/tar.gz/AppImage (packed).`,
            );
        }

        if (!seenToken.has(token)) {
            seenToken.add(token);
            builderTokens.push(token);
        }

        let entry = byOs.get(described.os);
        if (!entry) {
            entry = { formats: new Set(), wantsDevPeer: false, wantsProdPeer: false };
            byOs.set(described.os, entry);
        }

        entry.formats.add(described.format);
        if (described.format === 'dir' && described.peerHint.endsWith('-dev')) {
            entry.wantsDevPeer = true;
        } else {
            entry.wantsProdPeer = true;
        }
    }

    /** @type {Record<string, ElectronFormat[]>} */
    const formatsByOs = {};
    /** @type {string[]} */
    const peerTargets = [];

    for (const os of ['win', 'mac', 'linux']) {
        const entry = byOs.get(os);
        if (!entry) {
            continue;
        }

        const formats = [...entry.formats];
        formatsByOs[os] = formats;

        if (formats.some((format) => format !== 'dir') || entry.wantsProdPeer) {
            peerTargets.push(os);
        } else if (entry.wantsDevPeer) {
            peerTargets.push(`${os}-dev`);
        } else {
            peerTargets.push(os);
        }
    }

    return { builderTokens, peerTargets, formatsByOs };
}

/**
 * @param {string[]} builderTokens
 * @param {unknown} [electronPackaging]
 * @param {{ warn?: (message: string) => void, removalVersion?: string }} [options]
 */
export function resolveElectronTargets(builderTokens, electronPackaging, options = {}) {
    const shimmed = applyElectronPackagingShim(builderTokens, electronPackaging, options);
    return normalizeElectronBuilderTokens(shimmed);
}

/**
 * @param {ElectronFormat} format
 * @param {string} productName
 * @returns {string | null}
 */
export function electronFormatFileName(format, productName) {
    if (!productName) {
        return null;
    }

    switch (format) {
        case 'portable':
            return `${productName}.exe`;
        case 'nsis':
            return `${productName}-Setup.exe`;
        case 'msi':
            return `${productName}.msi`;
        case 'dmg':
            return `${productName}.dmg`;
        case 'tar.gz':
            return `${productName}.tar.gz`;
        case 'AppImage':
            return `${productName}.AppImage`;
        default:
            return null;
    }
}

/**
 * @param {ElectronFormat} format
 * @returns {string | null}
 */
export function electronFormatExt(format) {
    switch (format) {
        case 'portable':
        case 'nsis':
            return 'exe';
        case 'msi':
            return 'msi';
        case 'dmg':
            return 'dmg';
        case 'tar.gz':
            return 'tar.gz';
        case 'AppImage':
            return 'AppImage';
        default:
            return null;
    }
}

/**
 * @param {ElectronFormat} format
 * @returns {string | null}
 */
export function electronBuilderTargetName(format) {
    switch (format) {
        case 'portable':
            return 'portable';
        case 'nsis':
            return 'nsis';
        case 'msi':
            return 'msi';
        case 'dmg':
            return 'dmg';
        case 'tar.gz':
            return 'tar.gz';
        case 'AppImage':
            return 'AppImage';
        case 'dir':
            return 'dir';
        default:
            return null;
    }
}
