const base = require('./package.json').build;

module.exports = {
  ...base,
  appId: 'com.freq.moderator',
  productName: 'FREQ Moderation Studio',
  extraResources: [
    { from: 'controllers', to: 'controllers' },
    { from: 'roles/moderator.json', to: 'app-role.json' },
  ],
  win: {
    ...base.win,
    artifactName: 'FREQ-Moderation-Studio-${version}-Setup.${ext}',
  },
  nsis: {
    ...base.nsis,
    shortcutName: 'FREQ Moderation Studio',
  },
  portable: {
    artifactName: 'FREQ-Moderation-Studio-${version}-Portable.exe',
  },
};
