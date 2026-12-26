// system.js -- the words that differ between the systems. __PAW_OS__ is the shell's ('linux'), unset on Windows and in tests.
export const onLinux = () => globalThis.__PAW_OS__ === 'linux';
/** Where a removed file goes: 'the Recycle Bin' | 'the trash'. */
export const theBin = () => (onLinux() ? 'the trash' : 'the Recycle Bin');
