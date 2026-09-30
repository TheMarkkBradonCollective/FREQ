const base = require('./package.json').build;

module.exports = {
  ...base,
  appId: 'com.freq.production',
  productName: 'FREQ Production',
  extraResources: [
    { from: 'controllers', to: 'controllers' },
    { from: 'roles/production.json', to: 'app-role.json' },
    { from: '../dist', to: 'web' },
  ],
  win: {
    ...base.win,
    artifactName: 'FREQ-Production-${version}-Setup.${ext}',
  },
  nsis: {
    ...base.nsis,
    shortcutName: 'FREQ Production',
  },
  portable: {
    artifactName: 'FREQ-Production-${version}-Portable.exe',
  },
};
