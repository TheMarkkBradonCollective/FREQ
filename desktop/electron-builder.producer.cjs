const base = require('./package.json').build;

module.exports = {
  ...base,
  appId: 'com.freq.producer',
  productName: 'FREQ Show Production',
  extraResources: [
    { from: 'controllers', to: 'controllers' },
    { from: 'roles/producer.json', to: 'app-role.json' },
  ],
  win: {
    ...base.win,
    artifactName: 'FREQ-Show-Production-${version}-Setup.${ext}',
  },
  nsis: {
    ...base.nsis,
    shortcutName: 'FREQ Show Production',
  },
  portable: {
    artifactName: 'FREQ-Show-Production-${version}-Portable.exe',
  },
};
