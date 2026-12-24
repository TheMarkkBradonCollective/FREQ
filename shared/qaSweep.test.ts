import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('unknown paths render a real 404 page while /desk and / keep their routes', () => {
  const index = read('../index.tsx');
  assert.match(index, /const NotFoundPage/);
  assert.match(index, />404</);
  assert.match(index, /isNotFoundRoute/);
  assert.match(index, /cleanPath === '\/desk'/);
  assert.match(index, /href="\/"/);
});

test('offline station share links fetch the single station instead of falling back to Home', () => {
  const app = read('../App.tsx');
  const catalog = read('../services/catalogService.ts');
  assert.match(app, /getStationById/);
  assert.match(app, /deepLinkRequested/);
  assert.match(app, /deepLinkRequested\.current = true;\s*void getStationById\(wanted\)/);
  assert.equal(/listenerStations\.length === 0 \|\| deepLinkRequested/.test(app), false);
  assert.match(app, /setActiveStation\(station\)/);
  assert.match(catalog, /export async function getStationById/);
  assert.match(catalog, /\/stations\?station=\$\{encodeURIComponent\(id\)\}/);
  const api = read('../functions/api/[[path]].ts');
  assert.match(api, /url\.searchParams\.get\('station'\)/);
  assert.match(api, /where s\.id = \$\{singleId\}::uuid/);
  assert.match(api, /is_live: Boolean\(row\.is_live && fresh\)/);
});

test('year 2026 QA audit guards stay in the source', () => {
  const api = read('../functions/api/[[path]].ts');
  assert.match(api, /validateAccountPatch/);
  assert.match(api, /Object\.hasOwn\(RANK, roleKey\)/);
  assert.match(api, /Object\.hasOwn\(RANK, targetRole\)/);
  assert.match(api, /UUID_RE\.test\(targetUserId\)/);
  assert.match(api, /UUID_RE\.test\(target\)/);
  assert.match(api, /rateLimit\(sql, `signin:\$\{ip\}`, 30, 600\)/);
  assert.match(api, /let ok = false;\s*try \{\s*ok = await crypto\.subtle\.verify/);
  assert.match(api, /try \{\s*claims = JSON\.parse/);

  const cohost = read('../functions/api/cohost.ts');
  assert.match(cohost, /resolved_by = \$\{uid\}::uuid/);
  assert.match(cohost, /ownerProfile\.display_name \|\| ownerProfile\.handle \|\| 'Someone'/);
  assert.equal(cohost.includes("path === '/station-cohosts/runtime' || path === '/station-cohosts/runtime'"), false);

  const team = read('../functions/api/team.ts');
  assert.match(team, /const onAirHolder = holders\.A \?\? holders\.B;/);
  assert.match(team, /name: onAirHolder\?\.name \|\|/);

  const listener = read('../components/StationListenerView.tsx');
  assert.match(listener, /setOptimisticChats\(\[\]\);\s*setChatError\(null\);\s*setVoted\(null\);/);
  assert.match(listener, /if \(dead \|\| !body\?\.messages\) return;/);
  assert.match(listener, /dead = true;\s*if \(cloudTimer\) window\.clearInterval\(cloudTimer\);\s*if \(localTimer\) window\.clearInterval\(localTimer\);/);

  const room = read('../components/TeamRoom.tsx');
  assert.match(room, /const stationRef = useRef\(stationId\);/);
  assert.match(room, /if \(stationRef\.current !== target\) return;/);
  assert.match(room, /let dead = false;\s*const tick = async \(\) => \{\s*await refresh\(\);\s*if \(dead\) return;/);
  assert.match(room, /setPendingChats\(\[\]\);\s*setLibraryPick/);
  assert.match(room, /<SongRequestBoard stationId=\{stationId\} signedIn/);

  const billing = read('../components/BillingView.tsx');
  assert.match(billing, /const \[busyPlan, setBusyPlan\] = useState\(''\);/);
  assert.match(billing, /const busyRef = useRef\(false\);/);
  assert.match(billing, /if \(busyPlan \|\| busyRef\.current\) return;/);
  const accountSettings = read('../components/AccountSettingsView.tsx');
  assert.match(accountSettings, /const saveRef = useRef\(false\);/);
  const streamSettings = read('../components/StreamSettingsPanel.tsx');
  assert.match(streamSettings, /const saveRef = useRef\(false\);/);
  assert.match(billing, /setPlanError\(err instanceof Error/);
  assert.match(billing, /await refreshUser\(\)/);
  assert.match(billing, /disabled=\{user\.billing\.planId === plan\.id \|\| Boolean\(busyPlan\)\}/);

  const auth = read('../components/AuthView.tsx');
  assert.match(auth, /useEffect\(\(\) => \{\s*setMode\(initialMode\);/);
  assert.match(auth, /mode === 'signup' && password\.length < MIN_PASSWORD_LENGTH/);
  const goLive = read('../components/ChannelGoLive.tsx');
  assert.match(goLive, /authMode === 'signup' && authPassword\.length < MIN_PASSWORD_LENGTH/);
  const desk = read('../components/DeskLivePanel.tsx');
  assert.match(desk, /authMode === 'signup' && authPassword\.length < MIN_PASSWORD_LENGTH/);
});
