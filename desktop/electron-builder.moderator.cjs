const base = require('./package.json').build;

module.exports = {
  ...base,
  appId: 'com.freq.moderator',
  productName: 'FREQ Moderation',
  extraResources: [
    { from: 'controllers', to: 'controllers' },
    { from: 'roles/moderator.json', to: 'app-role.json' },
  ],
  win: {
    ...base.win,
    artifactName: 'FREQ-Moderator-${version}-Setup.${ext}',
  },
  nsis: {
    ...base.nsis,
    shortcutName: 'FREQ Moderation',
  },
  portable: {
    artifactName: 'FREQ-Moderator-${version}-Portable.exe',
  },
};
