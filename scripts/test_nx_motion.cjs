// Shared interface motion (side-games/nx-motion-v1.*): loaded once from the shared bottom navigation,
// follows the reduced-motion settings, and keeps the destructive actions behind a hold.
const fs=require('fs'),path=require('path'),assert=require('assert');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const js=read('side-games/nx-motion-v1.js'),css=read('side-games/nx-motion-v1.css'),ui=read('side-games/neon-arcade-ui-v1.js'),social=read('social/neon-social.js');
new Function(js);   // parses
// one loader, in the file every page already loads
assert(ui.includes("script[data-nx-motion]")&&ui.includes("nx-motion-v1.js'+v")&&ui.includes("nx-motion-v1.css'+v"),'neon-arcade-ui-v1.js must load the motion module once');
for(const page of ['neon-shell.html','side-games/index.html','draft-xi/draft.html'])assert(/neon-arcade-ui-v1\.js\?v=20\d{6}-[a-z0-9-]+/.test(read(page)),page+' must load the shared navigation with a dated token');
// reduced motion: the device setting and the in-game switch
assert(js.includes("matchMedia('(prefers-reduced-motion: reduce)')")&&js.includes("classList.contains('nx-reduced-effects')"),'Motion must follow both reduced-motion settings');
assert(css.includes('@media (prefers-reduced-motion:reduce)')&&css.includes('html.nx-reduced-effects .nxSettingToggle.nxm-flip span::after'),'CSS must switch the effects off for reduced motion');
assert(!/:is\([^)]*::(after|before)/.test(css),'A pseudo-element inside :is() drops the whole rule');
// hold to confirm guards leaving the party and signing out, before any page handler, with a fallback for assistive tech
assert(js.includes(`const HOLD_SEL = '[data-nx-party-leave],[data-act="leave-party"],[data-act="logout"]'`),'Hold-to-confirm targets changed');
assert(/window\.addEventListener\('click', e => \{\s*const hb = e\.target\.closest\?\.\(HOLD_SEL\);/.test(js)&&js.includes('e.preventDefault(); e.stopImmediatePropagation();'),'Unconfirmed taps must be stopped in the window capture phase');
assert(js.includes("if (e.detail === 0 && performance.now() - lastIntent > 600)")&&js.includes('confirm(`${holdLabel(hb)}?`)'),'A click without a press (screen reader) must fall back to a confirm dialog');
assert(js.includes("setAttribute('aria-description', 'Onaylamak için basılı tut')"),'Hold buttons must say how to confirm');
// the tab marker never reads layout for unrelated page changes
assert(js.includes('if (!hit) return;')&&js.includes('requestAnimationFrame(() => { queued = false; syncAll(); })'),'The tab observer must skip unrelated mutations and measure in a frame');
assert(js.includes("if (!fresh && pill.__active === activeNow && !pill.__stale) return;"),'The tab marker must not re-measure while the same tab stays active');
// magnetic lean only for a mouse
assert(js.includes("matchMedia('(hover: hover) and (pointer: fine)')")&&js.includes("e.pointerType !== 'mouse'"),'Magnetic buttons are for a mouse only');
// placeholders while the board or a returning player's profile has not answered yet
assert(social.includes("const profilePending=()=>!state.profile&&!state.profileReady;"),'A returning player must not see the create-a-name form while the profile loads');
assert(social.includes("state.lbReady[key]=true")&&social.includes('nxm-handoff'),'The leaderboard must show placeholders, then hand off to the rows');
console.log('nx motion: loader, reduced motion, hold to confirm, tab glide, placeholders OK');
