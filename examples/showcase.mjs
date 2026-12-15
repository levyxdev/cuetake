// A silent tour of CueTake's effects and transitions on a made-up SaaS, Orbit, for checking the Final by eye:
// the automatic camera, focus shots (timed, open and at a given zoom), a hidden then shown Cursor, hover,
// typing (and typing over a field), a spark on each click, keycaps, a spotlight, highlights (multiply and
// screen), blur and cover Masks that follow the page across a reload and one row of a list whose rows look
// alike as it scrolls, a fast-forward with its badge, a page scroll and a scroll inside a list, a modal
// dialog (beat 8) the camera eases out to show whole before zooming in on what is filled in it, with a menu
// opening inside it within the zoom, then heads wide as it closes, a same-document route change, a drag, a
// context menu, a full page load, a new Tab that fades in, its tab and the first with Orbit's favicon, a
// switch back that presses the first tab in the bar after the camera goes wide, and a popup window that
// scales in, framed whole with its chrome as a Dialog, and closes itself. It ends on the page that shows its
// last outcome, GitHub connected in Settings. It needs no network.
//
// The Start and End cards come from the Edit, not the Scenario: after `record`, copy showcase-logo.svg into
// the Take as styles/logo.svg, add these to its edit.json and `render` again:
//   "startCard": { "css": "start-card", "html": "<h1>Orbit</h1><p>A tour of the workspace, recorded with CueTake</p>", "logo": "styles/logo.svg" },
//   "endCard": { "css": "end-card", "html": "<h1>Ship with Orbit</h1><code>app.orbit.dev</code><a>Start free</a>", "logo": "styles/logo.svg" }
//
// example.com only supplies a stable HTTPS origin: prepare() answers each of its pages with a fixture.
export const config = {
  name: 'showcase',
  url: 'https://example.com',
  frame: { url: 'app.orbit.dev' },
  clickEffect: { draw: 'spark' },
  tabs: { transition: { fade: 0.35 } },
};

// Orbit's logo, small enough for a favicon, which every page names.
const favicon = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="#818cf8"/><stop offset=".5" stop-color="#f472b6"/><stop offset="1" stop-color="#fbbf24"/></linearGradient></defs><circle cx="8" cy="8" r="7" fill="url(#g)"/></svg>')}`;

const css = `<link rel="icon" href="${favicon}"><style>
  * { box-sizing: border-box }
  body { margin: 0; font: 15px/1.5 system-ui, -apple-system, sans-serif; color: #0f172a; background: #f6f7fb }
  button, a { cursor: pointer; font: inherit }
  .app { display: grid; grid-template-columns: 232px 1fr; min-height: 100vh }
  aside { position: sticky; top: 0; height: 100vh; padding: 22px 16px; background: #0f172a; color: #cbd5e1; display: flex; flex-direction: column; gap: 4px }
  .logo { display: flex; align-items: center; gap: 10px; font: 700 20px system-ui; color: white; margin: 0 8px 22px }
  .logo i { width: 26px; height: 26px; border-radius: 50%; background: conic-gradient(#818cf8, #f472b6, #fbbf24, #818cf8) }
  aside a { display: block; padding: 9px 12px; border-radius: 8px; color: #cbd5e1; text-decoration: none }
  aside a.on { background: #1e293b; color: white }
  aside a:hover { background: #1e293b }
  .me { margin-top: auto; padding: 12px; border-radius: 10px; background: #1e293b; font-size: 13px }
  .me b { display: block; color: white; font-size: 14px }
  main { padding: 26px 40px 60px }
  .top { display: flex; align-items: center; gap: 14px; margin-bottom: 26px }
  .search { flex: 1; max-width: 460px; position: relative }
  .search input { width: 100%; padding: 10px 14px; border: 1px solid #e2e8f0; border-radius: 10px; background: white; font: inherit }
  .search kbd { position: absolute; right: 10px; top: 9px; font: 12px system-ui; color: #64748b; border: 1px solid #e2e8f0; border-radius: 6px; padding: 1px 6px }
  .primary { padding: 10px 16px; border: 0; border-radius: 10px; background: #4f46e5; color: white; font-weight: 600 }
  .ghost { padding: 10px 16px; border: 1px solid #e2e8f0; border-radius: 10px; background: white; font-weight: 600 }
  h1 { margin: 0 0 4px; font-size: 28px } .sub { margin: 0 0 22px; color: #64748b }
  h2 { margin: 0 0 14px; font-size: 18px }
  .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 26px }
  .stat { padding: 18px; border-radius: 14px; background: white; box-shadow: 0 1px 2px #0f172a14 }
  .stat span { color: #64748b; font-size: 13px; display: flex; align-items: center; gap: 6px }
  .stat strong { display: block; font-size: 28px; margin-top: 4px }
  .stat em { font-style: normal; font-size: 13px; color: #059669 }
  .info { position: relative; width: 18px; height: 18px; border-radius: 50%; border: 0; background: #e2e8f0; color: #475569; font: 700 11px system-ui; cursor: help }
  .tip { position: absolute; left: 50%; top: 26px; transform: translateX(-50%); width: 220px; padding: 10px 12px; border-radius: 10px; background: #0f172a; color: white; font: 13px/1.4 system-ui; text-align: left; opacity: 0; pointer-events: none; transition: opacity .15s; z-index: 5 }
  .info:hover .tip { opacity: 1 }
  .grid { display: grid; grid-template-columns: 1.4fr 1fr; gap: 16px; margin-bottom: 26px }
  .panel { padding: 20px; border-radius: 14px; background: white; box-shadow: 0 1px 2px #0f172a14 }
  table { width: 100%; border-collapse: collapse; font-size: 14px }
  th { text-align: left; color: #64748b; font-weight: 500; padding: 8px 6px; border-bottom: 1px solid #e2e8f0 }
  td { padding: 10px 6px; border-bottom: 1px solid #f1f5f9 }
  .pill { padding: 2px 8px; border-radius: 99px; font-size: 12px; background: #eef2ff; color: #4338ca }
  .pill.ok { background: #ecfdf5; color: #047857 }
  .bar { height: 8px; border-radius: 99px; background: #eef2ff; overflow: hidden; margin: 14px 0 6px; display: none }
  .bar i { display: block; height: 100%; width: 0; background: linear-gradient(90deg, #6366f1, #ec4899); transition: width 12s linear }
  .report { display: none; margin-top: 14px; padding: 14px; border-radius: 10px; background: #f8fafc; border: 1px solid #e2e8f0 }
  .report p { margin: 4px 0 0; color: #334155 }
  .dark { padding: 22px; border-radius: 14px; background: #0b1020; color: #e2e8f0 }
  .dark h2 { color: white } .dark p { color: #94a3b8; margin: 0 0 14px }
  pre { margin: 0; padding: 16px; border-radius: 10px; background: #111833; font: 14px/1.7 ui-monospace, Menlo, monospace; color: #c7d2fe; white-space: pre-wrap }
  .log { height: 260px; overflow: auto; border: 1px solid #f1f5f9; border-radius: 10px }
  .log div { padding: 10px 14px; border-bottom: 1px solid #f1f5f9; font-size: 14px }
  .log div b { color: #4338ca }
  .palette { position: fixed; inset: 0; display: none; place-items: start center; padding-top: 140px; background: #0f172a66; z-index: 20 }
  .palette.open { display: grid }
  .palette .box { width: 560px; border-radius: 14px; background: white; box-shadow: 0 30px 80px #0f172a55; overflow: hidden }
  .palette input { width: 100%; padding: 18px 20px; border: 0; border-bottom: 1px solid #e2e8f0; font: 17px system-ui; outline: none }
  .palette li { list-style: none; padding: 12px 20px; display: flex; justify-content: space-between }
  .palette li.sel { background: #eef2ff; color: #3730a3 }
  .palette ul { margin: 0; padding: 6px 0 }
  .palette small { color: #94a3b8 }
  dialog { width: 480px; padding: 28px; border: 0; border-radius: 16px; box-shadow: 0 30px 80px #0f172a55; overflow: visible }
  dialog::backdrop { background: #0f172a66 }
  dialog .field input { width: 100% }
  dialog .select { display: inline-block }
  dialog .actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 8px }
  .me { cursor: pointer }
  .account { position: absolute; left: 16px; right: 16px; bottom: 96px; display: none; padding: 6px; border-radius: 10px; background: white; box-shadow: 0 16px 40px #0f172a55; z-index: 40 }
  .account button { display: block; width: 100%; padding: 8px 10px; border: 0; border-radius: 6px; background: none; color: #0f172a; text-align: left }
  .account button:hover { background: #eef2ff }
  .board { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px }
  .col { min-height: 520px; padding: 14px; border-radius: 14px; background: #eef0f6 }
  .col h3 { margin: 0 0 12px; font-size: 14px; color: #475569; display: flex; justify-content: space-between }
  .card { padding: 14px; margin-bottom: 10px; border-radius: 10px; background: white; box-shadow: 0 1px 2px #0f172a1f; cursor: grab; user-select: none }
  .card small { display: block; color: #64748b; margin-top: 4px }
  .card.ghost-drag { position: fixed; pointer-events: none; transform: rotate(2deg); box-shadow: 0 18px 40px #0f172a33; cursor: grabbing; z-index: 30 }
  .card.placeholder { opacity: .35 }
  /* While a card is held, the hand is closed wherever it is, over the card it lifted too. */
  body.dragging, body.dragging * { cursor: grabbing }
  .menu { position: fixed; display: none; width: 190px; padding: 6px; border-radius: 10px; background: white; box-shadow: 0 16px 40px #0f172a33; z-index: 40 }
  .menu button { display: block; width: 100%; padding: 8px 10px; border: 0; border-radius: 6px; background: none; text-align: left }
  .menu button:hover { background: #eef2ff }
  .toast { position: fixed; top: 22px; right: 24px; display: none; padding: 14px 18px; border-radius: 12px; background: #0f172a; color: white; box-shadow: 0 16px 40px #0f172a40; z-index: 50 }
  .field { margin-bottom: 18px } .field label { display: block; font-weight: 600; font-size: 14px; margin-bottom: 6px }
  .field input { width: 420px; padding: 10px 14px; border: 1px solid #cbd5e1; border-radius: 10px; font: inherit }
  .row { display: flex; align-items: center; justify-content: space-between; width: 520px; padding: 14px 0; border-top: 1px solid #f1f5f9 }
  .switch { width: 46px; height: 26px; border: 0; border-radius: 99px; background: #cbd5e1; position: relative; transition: background .2s }
  .switch::after { content: ''; position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 50%; background: white; transition: left .2s }
  .switch[aria-checked=true] { background: #4f46e5 } .switch[aria-checked=true]::after { left: 23px }
  .select { position: relative } .select > button { min-width: 160px; text-align: left }
  .select ul { position: absolute; right: 0; top: 46px; margin: 0; padding: 6px; width: 180px; list-style: none; border-radius: 10px; background: white; box-shadow: 0 16px 40px #0f172a33; display: none; z-index: 10 }
  .select li { padding: 8px 10px; border-radius: 6px; cursor: pointer } .select li:hover { background: #eef2ff }
  .status { display: none; margin-left: 12px; color: #047857; font-weight: 600 }
</style>`;

const sidebar = active => `<aside>
  <div class="logo"><i></i>Orbit</div>
  <a href="/" data-route class="${active === 'overview' ? 'on' : ''}">Overview</a>
  <a href="/board" data-route class="${active === 'board' ? 'on' : ''}">Board</a>
  <a href="/settings" class="${active === 'settings' ? 'on' : ''}">Settings</a>
  <div class="me" role="button" aria-label="Account"><b>Ada Lovelace</b><span class="email">ada.lovelace@orbit.dev</span></div>
  <div class="account" id="account" role="menu"><button role="menuitem">Profile</button><button role="menuitem">Switch workspace</button><button role="menuitem">Sign out</button></div>
</aside>`;

// Each entry names its author by email, so the rows look alike; the Scenario covers one of them, .guest.
const activity = Array.from({ length: 28 }, (_, i) => {
  const who = ['mira', 'jonas', 'ada', 'kenji', 'lea', 'omar', 'priya'][i % 7];
  const what = ['opened', 'reviewed', 'commented on', 'closed', 'merged'][i % 5];
  return `<div><b${i === 3 ? ' class="guest"' : ''}>${who}.${10 + i}@orbit.dev</b> ${what} #${500 - i * 3} · ${i + 2}h ago</div>`;
}).join('');

const overview = `<section id="overview">
  <div class="top">
    <div class="search"><input id="q" placeholder="Search releases…" aria-label="Search releases"><kbd>⌘K</kbd></div>
    <button class="ghost">Invite</button><button class="primary" id="new">New project</button>
  </div>
  <h1 id="hello">Good morning, Ada</h1>
  <p class="sub">Here is how the Orbit workspace is moving this week.</p>
  <div class="stats">
    <div class="stat"><span>Active projects</span><strong id="projects">12</strong><em>+2 this week</em></div>
    <div class="stat"><span>Open tasks</span><strong>48</strong><em>−6 since Monday</em></div>
    <div class="stat" id="cycle"><span>Cycle time <button class="info" aria-label="About cycle time">?<span class="tip">Median time from a task starting to it shipping, over the last 30 days.</span></button></span><strong>3.2 days</strong><em>−0.8 days</em></div>
    <div class="stat"><span>Deploys</span><strong>164</strong><em>+21%</em></div>
  </div>
  <div class="grid">
    <div class="panel"><h2>Releases</h2>
      <table><thead><tr><th>Version</th><th>Owner</th><th>Status</th><th>Shipped</th></tr></thead><tbody id="releases">
        <tr><td>v2.6.0</td><td>Mira</td><td><span class="pill">In review</span></td><td>—</td></tr>
        <tr><td>v2.5.2</td><td>Jonas</td><td><span class="pill ok">Live</span></td><td>Dec 8</td></tr>
        <tr><td>v2.5.1</td><td>Kenji</td><td><span class="pill ok">Live</span></td><td>Dec 2</td></tr>
        <tr><td>v2.5.0</td><td>Ada</td><td><span class="pill ok">Live</span></td><td>Nov 27</td></tr>
        <tr><td>v2.4.3</td><td>Lea</td><td><span class="pill ok">Live</span></td><td>Nov 18</td></tr>
        <tr><td>v2.4.2</td><td>Omar</td><td><span class="pill ok">Live</span></td><td>Nov 11</td></tr>
      </tbody></table>
    </div>
    <div class="panel"><h2>Weekly report</h2>
      <p class="sub" style="margin:0">Summarize this week's shipping across every project.</p>
      <button class="primary" id="gen" style="margin-top:14px">Generate weekly report</button>
      <div class="bar" id="bar"><i></i></div>
      <div class="report" id="report" role="region" aria-label="Report"><b>Week 49 summary</b>
        <p>Shipping velocity is up 18% week over week, with 7 releases and no rollbacks.</p></div>
    </div>
  </div>
  <div class="grid">
    <div class="dark" id="api"><h2>API access</h2>
      <p>Call the Orbit API from your scripts with a workspace key.</p>
      <pre id="snippet">curl https://api.orbit.dev/v1/projects \\
  -H "Authorization: Bearer <span class="key">sk_live_51Hq8ZtLkq2Xw9vR7mPq</span>"</pre>
    </div>
    <div class="panel"><h2>Activity</h2><div class="log" id="log">${activity}<div id="oldest"><b>Ada</b> created the Orbit workspace · 3 weeks ago</div></div></div>
  </div>
</section>`;

const cards = (list, col) => list.map(([title, meta]) => `<div class="card" data-col="${col}"><b>${title}</b><small>${meta}</small></div>`).join('');
const board = `<section id="board" hidden>
  <div class="top"><h1 style="margin:0">Board</h1></div>
  <div class="board">
    <div class="col" data-col="backlog"><h3>Backlog <span>3</span></h3>${cards([['Onboarding emails', 'Growth · Lea'], ['Pricing page', 'Web · Omar'], ['Audit log export', 'Platform · Kenji']], 'backlog')}</div>
    <div class="col" data-col="doing"><h3>In progress <span>2</span></h3>${cards([['SSO for teams', 'Platform · Ada'], ['Faster search', 'Core · Mira']], 'doing')}</div>
    <div class="col" data-col="done"><h3>Done <span>2</span></h3>${cards([['Dark mode', 'Web · Jonas'], ['Usage alerts', 'Core · Priya']], 'done')}</div>
  </div>
  <div class="menu" id="menu" role="menu"><button role="menuitem">Open</button><button role="menuitem">Duplicate</button><button role="menuitem">Copy link</button><button role="menuitem">Archive</button></div>
</section>`;

const palette = `<div class="palette" id="palette"><div class="box" role="dialog" aria-modal="true" aria-label="Command palette">
  <input id="cmd" placeholder="Type a command or search…" aria-label="Command">
  <ul id="cmds"><li data-go="/board">Go to Board <small>G B</small></li><li data-go="/">Go to Overview <small>G O</small></li><li data-go="/settings">Open Settings <small>G S</small></li><li>Generate weekly report <small>R</small></li><li>Invite a teammate <small>I</small></li></ul>
</div></div>`;

// A modal dialog, centered over the Overview, with a menu of its own.
const newProject = `<dialog id="newProject" aria-labelledby="np-title"><form method="dialog">
  <h2 id="np-title">New project</h2>
  <p class="sub">Projects group the tasks, releases and people shipping them.</p>
  <div class="field"><label for="np-name">Project name</label><input id="np-name" placeholder="Mobile app" autocomplete="off"></div>
  <div class="field"><label>Template</label><div class="select"><button type="button" class="ghost" id="np-template">Blank ▾</button><ul role="listbox"><li role="option">Blank</li><li role="option">Kanban</li><li role="option">Roadmap</li></ul></div></div>
  <div class="actions"><button type="button" class="ghost" id="np-cancel">Cancel</button><button class="primary">Create project</button></div>
</form></dialog>`;

// The sidebar's account card opens its menu above it, on every page.
const accountScript = `<script>
  document.querySelector('.me').onclick = () => { const m = document.querySelector('#account'); m.style.display = m.style.display === 'block' ? 'none' : 'block'; };
  document.querySelector('#account').onclick = () => document.querySelector('#account').style.display = 'none';
</script>`;

const appScript = `<script>
  const $ = s => document.querySelector(s);
  const show = path => {
    const onBoard = path === '/board';
    $('#overview').hidden = onBoard; $('#board').hidden = !onBoard;
    document.querySelectorAll('[data-route]').forEach(a => a.classList.toggle('on', a.getAttribute('href') === path));
    scrollTo(0, 0);
  };
  const go = path => { history.pushState({}, '', path); show(path); };
  document.querySelectorAll('[data-route]').forEach(a => a.onclick = e => { e.preventDefault(); go(a.getAttribute('href')); });
  addEventListener('popstate', () => show(location.pathname));
  show(location.pathname);

  const np = $('#newProject'), npList = np.querySelector('.select ul');
  $('#new').onclick = () => { $('#np-name').value = ''; np.showModal(); };
  $('#np-template').onclick = () => npList.style.display = npList.style.display === 'block' ? 'none' : 'block';
  npList.querySelectorAll('li').forEach(li => li.onclick = () => { $('#np-template').textContent = li.textContent + ' ▾'; npList.style.display = 'none'; });
  $('#np-cancel').onclick = () => np.close();
  np.querySelector('form').onsubmit = () => $('#projects').textContent = +$('#projects').textContent + 1;

  $('#q').oninput = e => document.querySelectorAll('#releases tr').forEach(tr => tr.hidden = !tr.cells[0].textContent.includes(e.target.value.trim()));

  $('#gen').onclick = () => {
    $('#gen').disabled = true; $('#gen').textContent = 'Generating…';
    $('#bar').style.display = 'block'; requestAnimationFrame(() => requestAnimationFrame(() => $('#bar i').style.width = '100%'));
    setTimeout(() => { $('#bar').style.display = 'none'; $('#report').style.display = 'block'; $('#gen').textContent = 'Report ready'; }, 12000);
  };

  const pal = $('#palette'), items = () => [...document.querySelectorAll('#cmds li')].filter(li => !li.hidden);
  const mark = () => items().forEach((li, i) => li.classList.toggle('sel', i === 0));
  addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); pal.classList.add('open'); $('#cmd').value = ''; items(); document.querySelectorAll('#cmds li').forEach(li => li.hidden = false); mark(); $('#cmd').focus(); }
    else if (e.key === 'Escape') { pal.classList.remove('open'); $('#menu').style.display = 'none'; }
  });
  $('#cmd').oninput = e => { const q = e.target.value.toLowerCase(); document.querySelectorAll('#cmds li').forEach(li => li.hidden = !li.textContent.toLowerCase().includes(q)); mark(); };
  $('#cmd').onkeydown = e => { if (e.key === 'Enter') { const li = items()[0]; pal.classList.remove('open'); if (li?.dataset.go) go(li.dataset.go); } };

  // Cards drag between columns with the pointer, and a right click opens their menu.
  let drag = null, target = null;
  const counts = () => document.querySelectorAll('.col').forEach(c => c.querySelector('h3 span').textContent = c.querySelectorAll('.card:not(.ghost-drag)').length);
  document.addEventListener('mousedown', e => {
    const card = e.target.closest('.card'); if (!card || e.button !== 0) return;
    const r = card.getBoundingClientRect();
    const ghost = card.cloneNode(true); ghost.classList.add('ghost-drag'); ghost.style.width = r.width + 'px'; document.body.append(ghost);
    drag = { card, ghost, dx: e.clientX - r.left, dy: e.clientY - r.top }; card.classList.add('placeholder');
    ghost.style.left = r.left + 'px'; ghost.style.top = r.top + 'px'; document.body.classList.add('dragging');
  });
  document.addEventListener('mousemove', e => { if (!drag) return; drag.ghost.style.left = e.clientX - drag.dx + 'px'; drag.ghost.style.top = e.clientY - drag.dy + 'px'; });
  document.addEventListener('mouseup', e => {
    if (!drag) return;
    const col = document.elementFromPoint(e.clientX, e.clientY)?.closest('.col');
    if (col) col.append(drag.card);
    drag.card.classList.remove('placeholder'); drag.ghost.remove(); drag = null; document.body.classList.remove('dragging'); counts();
  });
  document.addEventListener('contextmenu', e => {
    const card = e.target.closest('.card'); if (!card) return;
    e.preventDefault(); target = card;
    const m = $('#menu'); m.style.left = e.clientX + 4 + 'px'; m.style.top = e.clientY + 4 + 'px'; m.style.display = 'block';
  });
  $('#menu').onclick = e => {
    const b = e.target.closest('button'); if (!b) return; $('#menu').style.display = 'none';
    if (b.textContent === 'Duplicate') { const copy = target.cloneNode(true); copy.querySelector('b').textContent += ' (copy)'; copy.id = 'copy'; target.after(copy); counts(); }
  };
</script>`;

const app = `<!doctype html><title>Orbit</title>${css}<div class="app">${sidebar('overview')}<main>${overview}${board}</main></div>${palette}${newProject}${accountScript}${appScript}`;

const settings = `<!doctype html><title>Settings · Orbit</title>${css}<div class="app">${sidebar('settings')}<main>
  <h1>Workspace settings</h1><p class="sub">Changes apply to everyone in the workspace.</p>
  <div class="panel" style="max-width:640px">
    <div class="field"><label for="name">Workspace name</label><input id="name" value="Orbit Labs"></div>
    <div class="row"><div><b>Weekly digest</b><br><small style="color:#64748b">Email a summary every Monday.</small></div><button class="switch" role="switch" aria-checked="false" aria-label="Weekly digest"></button></div>
    <div class="row"><div><b>Theme</b><br><small style="color:#64748b">How Orbit looks for new members.</small></div>
      <div class="select"><button class="ghost" id="theme">System ▾</button><ul role="listbox"><li role="option">System</li><li role="option">Light</li><li role="option">Dark</li></ul></div></div>
    <div class="row"><div><b>GitHub</b><br><small style="color:#64748b">Link pull requests to tasks.</small></div><div><button class="ghost" id="connect">Connect GitHub</button><span class="status" id="gh"></span></div></div>
    <div class="row"><div><b>Developer docs</b><br><small style="color:#64748b">Guides for the API and the CLI.</small></div><a class="ghost" href="/docs" target="_blank" style="text-decoration:none;color:inherit">Read the docs</a></div>
    <div style="margin-top:18px"><button class="primary" id="save">Save changes</button></div>
  </div>
</main></div>
<div class="toast" role="status" id="toast">✓ Settings saved for <b id="saved"></b></div>
${accountScript}
<script>
  const $ = s => document.querySelector(s);
  $('.switch').onclick = e => e.currentTarget.setAttribute('aria-checked', e.currentTarget.getAttribute('aria-checked') !== 'true');
  $('#theme').onclick = () => { const ul = $('.select ul'); ul.style.display = ul.style.display === 'block' ? 'none' : 'block'; };
  document.querySelectorAll('.select li').forEach(li => li.onclick = () => { $('#theme').textContent = li.textContent + ' ▾'; $('.select ul').style.display = 'none'; });
  $('#save').onclick = () => { $('#saved').textContent = $('#name').value; $('#toast').style.display = 'block'; setTimeout(() => $('#toast').style.display = 'none', 6000); };
  $('#connect').onclick = () => window.open('/connect', 'connect', 'popup,width=460,height=520');
  addEventListener('message', e => { if (e.origin !== location.origin) return; $('#connect').style.display = 'none'; $('#gh').textContent = '✓ Connected as ' + e.data.user; $('#gh').style.display = 'inline'; });
</script>`;

const docs = `<!doctype html><title>Docs · Orbit</title>${css}
<div style="max-width:820px;margin:0 auto;padding:48px 40px 400px">
  <div class="logo" style="color:#0f172a;margin:0 0 28px"><i></i>Orbit Docs</div>
  <h1>Getting started</h1><p class="sub">Everything you need to work with Orbit from your terminal and your scripts.</p>
  ${['Install the CLI', 'Authenticate', 'Projects and tasks', 'Webhooks'].map(h => `<h2 style="margin-top:36px">${h}</h2><p style="color:#475569">Orbit keeps every project, task and release in one place. This section explains how ${h.toLowerCase()} works, with examples you can paste into a terminal and run as they are.</p><p style="color:#475569">Each command prints JSON, so it composes with the tools you already use.</p>`).join('')}
  <h2 style="margin-top:36px" id="keys">Keyboard shortcuts</h2>
  <div class="panel"><table><tbody>
    <tr><td>Open the command palette</td><td><kbd>⌘</kbd> <kbd>K</kbd></td></tr>
    <tr><td>Go to Board</td><td><kbd>G</kbd> <kbd>B</kbd></td></tr>
    <tr><td>New task</td><td><kbd>C</kbd></td></tr>
  </tbody></table>
  <button class="primary" id="copy" style="margin-top:14px">Copy cheat sheet</button><span class="status" id="copied">Copied</span></div>
</div>
<script>document.querySelector('#copy').onclick = () => document.querySelector('#copied').style.display = 'inline';</script>`;

const connect = `<!doctype html><title>Authorize Orbit</title>${css}<body style="background:white">
<div style="padding:32px">
  <div class="logo" style="color:#0f172a;margin:0 0 20px"><i></i>Orbit</div>
  <h1 style="font-size:22px">Authorize Orbit</h1>
  <p class="sub">Orbit will read your repositories and pull requests.</p>
  <ul style="color:#475569;padding-left:18px"><li>Read repository metadata</li><li>Read pull requests</li></ul>
  <button class="primary" id="authorize" style="width:100%;margin-top:12px">Authorize</button>
</div>
<script>document.querySelector('#authorize').onclick = () => { window.opener.postMessage({ user: 'ada' }, location.origin); setTimeout(() => window.close(), 400); };</script>`;

const pages = { '/': app, '/board': app, '/settings': settings, '/docs': docs, '/connect': connect };
// Seconds the server takes for each page, so the full load to Settings shows as a wait.
const delays = { '/settings': 2500 };

/** The box around several boxes, with `pad` CSS px on every side. */
function around(boxes, pad = 12) {
  const x = Math.min(...boxes.map(b => b.x)) - pad, y = Math.min(...boxes.map(b => b.y)) - pad;
  const right = Math.max(...boxes.map(b => b.x + b.width)) + pad, bottom = Math.max(...boxes.map(b => b.y + b.height)) + pad;
  return { x, y, width: right - x, height: bottom - y };
}
const center = box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

export async function prepare(page) {
  await page.context().route('https://example.com/**', async route => {
    const path = new URL(route.request().url()).pathname, body = pages[path];
    if (delays[path]) await new Promise(resolve => setTimeout(resolve, delays[path]));
    return body ? route.fulfill({ contentType: 'text/html; charset=utf-8', body }) : route.fulfill({ status: 404 });
  });
  await page.goto('https://example.com/');
  await page.locator('#hello').waitFor();
}

export async function run(d) {
  const page = d.page;
  // Masks first, so they cover the Take from its first frame: the account's email, blurred on every page,
  // the live key, covered, and one email among look-alikes in the Activity list, covered.
  await d.mask(page.locator('.email'));
  await d.mask(page.locator('.key'), { effect: 'cover', color: '#1e293b' });
  await d.mask(page.locator('.guest'), { effect: 'cover' });
  // The page alone at first.
  await d.hideCursor();
  await d.at(1.5);

  // Beat 1: a timed focus shot on the greeting and the figures, then the Cursor comes in.
  const hello = await page.locator('#hello').boundingBox(), stats = await page.locator('.stats').boundingBox();
  await d.focus(around([hello, stats]), { for: 3 });
  await d.wait(3000);
  await d.showCursor();
  await d.wait(500);

  // Beat 2: hover reveals a tooltip; a shot at zoom 2 keeps the card around it in view.
  await d.hover(page.getByRole('button', { name: 'About cycle time' }));
  const tip = page.locator('#cycle .tip');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#cycle .tip')).opacity === '1');
  await d.focus(around([await page.locator('#cycle').boundingBox(), await tip.boundingBox()]), { for: 2.5, zoom: 2 });
  await d.wait(2500);

  // Beat 3: the figure the tooltip explains, spotlit.
  const cycle = await d.mask(page.locator('#cycle'), { effect: 'spotlight' });
  await d.wait(2200);
  cycle.end();
  await d.wait(400);

  // Beat 4: typing filters the table, then typing over the query narrows it again.
  const q = page.getByLabel('Search releases');
  await d.type(q, 'v2.5');
  await d.wait(1200);
  await d.type(q, 'v2.4', { replace: true });
  const rows = await page.locator('#releases tr:not([hidden])').count();
  if (rows !== 2) throw new Error(`The search for v2.4 shows ${rows} rows`);
  await d.wait(1500);

  // Beat 5: a long wait, fast-forwarded with its badge, then the report it produced, with a phrase highlighted.
  await d.wait(400);
  await d.click(page.getByRole('button', { name: 'Generate weekly report' }));
  const report = page.getByRole('region', { name: 'Report' });
  await d.fastForward(() => report.waitFor(), { rate: 4, badge: true });
  const shot = await d.focus(report);
  await d.wait(600);
  const up = await d.mask(report, { effect: 'highlight', text: 'up 18% week over week' });
  await d.wait(2200);
  up.end();
  shot.end();
  await d.wait(300);

  // Beat 6: down the page to the API card; the key stays covered, the endpoint is highlighted on the dark card.
  await d.scroll(page.locator('#api'), { block: 'center' });
  const api = await d.focus(page.locator('#api'));
  await d.wait(500);
  const endpoint = await d.mask(page.locator('#snippet'), { effect: 'highlight', blend: 'screen', text: 'https://api.orbit.dev/v1/projects' });
  await d.wait(2200);
  endpoint.end();
  api.end();

  // Beat 7: a scroll inside the Activity list, down to its oldest entry; only the covered email's row is covered, until it leaves the list.
  const oldest = page.locator('#oldest');
  await d.scroll(oldest, { block: 'end' });
  await d.focus(around([await oldest.boundingBox()], 16), { for: 2.2 });
  await d.wait(2200);
  await d.scroll(page.locator('#hello'), { block: 'start' });
  await d.wait(600);

  // Beat 8: New project opens a modal dialog. The camera eases out from the click until the whole dialog
  // shows, rests there, zooms in on the name typed into it, keeps that zoom as the Template menu opens
  // beside its button, and heads back wide as Create project closes the dialog.
  await d.click(page.getByRole('button', { name: 'New project' }));
  const dialog = page.getByRole('dialog', { name: 'New project' });
  await dialog.waitFor();
  await d.wait(1200);
  await d.type(dialog.getByLabel('Project name'), 'Mobile app', { replace: true });
  await d.click(dialog.locator('#np-template'));
  await d.click(dialog.getByRole('option', { name: 'Kanban' }));
  await d.wait(400);
  await d.click(dialog.getByRole('button', { name: 'Create project' }));
  await dialog.waitFor({ state: 'hidden' });
  const projects = (await page.locator('#projects').textContent()).trim();
  if (projects !== '13') throw new Error(`Active projects reads ${projects}`);
  await d.wait(1500);

  // Beat 9: the command palette, from a named Shortcut, routes to the Board without a reload as Enter shows.
  await d.press('Meta+K', { name: 'Commands' });
  const cmd = page.getByRole('textbox', { name: 'Command' });
  await cmd.waitFor();
  await d.type(cmd, 'board');
  await d.wait(500);
  await d.press('Enter');
  await page.locator('#board').waitFor();
  await d.wait(900);

  // Beat 10: drag a card from Backlog to In progress.
  const card = page.locator('.card', { hasText: 'Onboarding emails' });
  const from = center(await card.boundingBox());
  const doing = await page.locator('.col[data-col=doing]').boundingBox();
  await d.drag(from, { x: doing.x + doing.width / 2, y: doing.y + 300 });
  if (await page.locator('.col[data-col=doing] .card', { hasText: 'Onboarding emails' }).count() !== 1) throw new Error('The card did not move to In progress');
  await d.wait(1200);

  // Beat 11: a right click opens the card's menu; Duplicate adds a copy below it.
  await d.click(page.locator('.card', { hasText: 'Pricing page' }), { button: 'right' });
  await page.getByRole('menu').waitFor();
  await d.click(page.getByRole('menuitem', { name: 'Duplicate' }));
  const copy = page.locator('#copy');
  await copy.waitFor();
  await d.focus(around([await page.locator('.card', { hasText: 'Pricing page' }).first().boundingBox(), await copy.boundingBox()]), { for: 2 });
  await d.wait(2000);

  // Beat 12: a full page load to Settings, whose server is slow; the masked email is masked there too.
  await d.click(page.getByRole('link', { name: 'Settings' }), { focus: false });
  const heading = page.getByRole('heading', { name: 'Workspace settings' });
  await d.fastForward(() => heading.waitFor());
  await d.wait(600);

  // Beat 13: rename the workspace, flip a switch, pick from a menu, save; the toast shows far from the button.
  await d.type(page.getByLabel('Workspace name'), 'Orbit Studio', { replace: true });
  await d.click(page.getByRole('switch', { name: 'Weekly digest' }));
  await d.click(page.locator('#theme'));
  await d.click(page.getByRole('option', { name: 'Dark' }));
  await d.wait(400);
  await d.click(page.getByRole('button', { name: 'Save changes' }));
  const toast = page.locator('#toast');
  await toast.waitFor();
  if (!(await toast.textContent()).includes('Orbit Studio')) throw new Error(`The toast says "${await toast.textContent()}"`);
  await d.focus(toast, { for: 2.5 });
  await d.wait(2500);

  // Beat 14: the docs open in a new Tab, which fades in; scroll to the shortcuts and copy them.
  const settingsPage = page;
  const docsOpened = settingsPage.waitForEvent('popup');
  await d.click(settingsPage.getByRole('link', { name: 'Read the docs' }));
  const docsTab = await docsOpened;
  await docsTab.locator('#keys').waitFor();
  await d.wait(1000);
  await d.focus(await d.scroll(docsTab.locator('#keys'), { block: 'start' }), { for: 1.5 });
  await d.wait(1500);
  await d.click(docsTab.getByRole('button', { name: 'Copy cheat sheet' }));
  await docsTab.locator('#copied').waitFor();
  await d.wait(1500);

  // Beat 15: the story goes on in Settings, so pressing its tab in the bar brings it back; a popup window
  // scales in over it, authorizes, and closes itself; the ending holds on the connection, wide.
  await d.switchTo(settingsPage);
  await d.wait(500);
  const popupOpened = settingsPage.waitForEvent('popup');
  await d.click(settingsPage.getByRole('button', { name: 'Connect GitHub' }));
  const popup = await popupOpened;
  await popup.getByRole('button', { name: 'Authorize' }).waitFor();
  await d.wait(700);
  const closed = popup.waitForEvent('close');
  await d.click(popup.getByRole('button', { name: 'Authorize' }));
  await closed; // the shot belongs to Settings, once it is in front again
  const gh = settingsPage.locator('#gh');
  await gh.waitFor();
  if (!(await gh.textContent()).includes('Connected as ada')) throw new Error(`GitHub shows "${await gh.textContent()}"`);
  await d.focus(gh, { for: 2 });
  await d.wait(2000);

  await d.wait(2000); // the ending, wide
  return {
    releasesShown: rows,
    projects,
    toast: (await toast.textContent()).trim(),
    github: (await gh.textContent()).trim(),
    copied: await docsTab.locator('#copied').isVisible(),
  };
}
