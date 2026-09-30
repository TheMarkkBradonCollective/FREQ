const base = require('./package.json').build;

module.exports = {
  ...base,
  appId: 'com.freq.djstudio',
  productName: 'FREQ DJ Studio',
  extraResources: [
    { from: 'controllers', to: 'controllers' },
    { from: 'roles/dj.json', to: 'app-role.json' },
  ],
  win: {
    ...base.win,
    artifactName: 'FREQ-DJ-Studio-${version}-${os}-${arch}.${ext}',
  },
  nsis: {
    ...base.nsis,
    shortcutName: 'FREQ DJ Studio',
  },
  portable: {
    artifactName: 'FREQ-DJ-Studio-${version}-Portable.exe',
  },
};
