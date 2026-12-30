/**
 * PP-22775 - The settings are filled in and saved only with a message of the login window opened by the connect button.
 * Runs the REAL connect.js with jQuery/window stubs, no dependencies.
 *
 * Run:
 *   node tests/connectTest.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '../payrexx', file), 'utf8');
const source = read('views/js/connect.js');
const platforms = [...read('src/Config/PayrexxConfig.php').match(/getPlatforms[\s\S]*?\];/)[0].matchAll(/'([^']+)' =>/g)].map((m) => m[1]);

function setup(platform = 'payrexx.com') {
    const state = { saved: [], fields: { '#payrexx-platform-select': platform }, disabled: false };
    let onMessage;
    const $ = (selector) => ({
        val: (value) => (value === undefined ? state.fields[selector] : (state.fields[selector] = value)),
        prop: (name, value) => { state.disabled = value; },
        click: () => state.saved.push(Object.values(state.fields).join(' ')),
    });
    const window = {
        screenLeft: 0, screenTop: 0, innerWidth: 1000, innerHeight: 1000,
        addEventListener: (type, handler) => { onMessage = handler; },
        open: () => state.popup,
    };
    const context = { window, document: {}, $, clearInterval: () => {}, setInterval: (fn) => { state.tick = fn; } };
    vm.runInNewContext(source, context);
    state.connect = (popup = { closed: false }) => { state.popup = popup; context.connect(); return popup; };
    state.message = (origin, from, data = { instance: { name: 'shop', apikey: 'key' } }) => onMessage({ origin, source: from, data });
    return state;
}

let passed = 0;
let failed = 0;
function test(name, expected, fn) {
    let actual;
    try { actual = JSON.stringify(fn()); } catch (e) { actual = e.message; }
    if (actual === JSON.stringify(expected)) { passed++; console.log(`  PASS  ${name}`); return; }
    failed++;
    console.log(`  FAIL  ${name}\n        -> expected ${JSON.stringify(expected)}, got ${actual}`);
}

for (const platform of platforms) {
    test(`login window of ${platform} is saved`, [`${platform} shop key`], () => {
        const s = setup(platform); s.message(`https://login.${platform}`, s.connect());
        return s.saved;
    });
}
test('message without a started connect is ignored', [], () => {
    const s = setup();
    s.message('https://login.payrexx.com', {});
    s.message('https://login.payrexx.com', null);
    return s.saved;
});
test('message of another window is ignored', [], () => {
    const s = setup(); s.connect();
    s.message('https://login.payrexx.com', {});
    return s.saved;
});
for (const origin of ['https://example.test', 'http://login.payrexx.com', 'https://login.payrexx.com.example.test', 'https://login.ideal-pay.ch', 'null']) {
    test(`message from ${origin} is ignored`, [], () => {
        const s = setup(); s.message(origin, s.connect());
        return s.saved;
    });
}
test('an ignored message does not end the connect', ['payrexx.com shop key'], () => {
    const s = setup(); const popup = s.connect();
    s.message('https://example.test', {});
    s.message('https://login.payrexx.com', popup);
    return s.saved;
});
test('platform changed after opening: saved with the platform of the login', ['payrexx.com shop key'], () => {
    const s = setup(); const popup = s.connect(); s.fields['#payrexx-platform-select'] = 'ideal-pay.ch';
    s.message('https://login.payrexx.com', popup);
    return s.saved;
});
test('message right after the window closed is saved', ['payrexx.com shop key'], () => {
    const s = setup(); const popup = s.connect(); popup.closed = true; s.tick();
    s.message('https://login.payrexx.com', popup);
    return s.saved;
});
test('blocked login window: the button is active again', false, () => {
    const s = setup(); s.connect(null); s.tick();
    return s.disabled;
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
