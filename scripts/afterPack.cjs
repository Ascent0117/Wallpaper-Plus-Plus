const path = require('node:path');
const fs = require('node:fs');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const exePath = path.join(context.appOutDir, 'Wallpaper++.exe');
  const iconPath = path.join(context.packager.projectDir, 'build', 'icon.ico');

  if (!fs.existsSync(exePath) || !fs.existsSync(iconPath)) {
    console.warn('[afterPack] Skipped rcedit: missing exe or icon');
    return;
  }

  const rceditModule = require('rcedit');
  const rcedit = typeof rceditModule === 'function' ? rceditModule : rceditModule.rcedit;

  const appVer = (context.packager.appInfo && context.packager.appInfo.version) || '1.0.0';
  const winVer = `${appVer.replace(/[^0-9.]/g, '')}.0`;

  await rcedit(exePath, {
    icon: iconPath,
    'version-string': {
      ProductName: 'Wallpaper++',
      FileDescription: 'Wallpaper++',
      InternalName: 'Wallpaper++',
      OriginalFilename: 'Wallpaper++.exe',
      CompanyName: 'Ascent0117',
      LegalCopyright: 'Copyright (c) 2026 Ascent0117',
    },
    'file-version': winVer,
    'product-version': winVer,
  });

  console.log('[afterPack] Embedded unified icon & metadata into', exePath);
};
