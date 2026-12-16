// One task in Orbit, a made-up SaaS, as a real user would do it, in about 45 seconds and with no Start or End
// card: create a project, plan it and get its estimate, then rename the workspace. It is the Take a change to
// the camera is checked on, so each beat shows a case the camera must handle, named below; and it is written
// for the camera ADR 0022 describes: no `d.focus` follows a result, since the camera shows what an action
// changed. What to look at in the Final:
//
// 1. The opening: the Overview, wide.
// 2. A Dialog: New project is clicked at the top right and the Dialog opens in the middle, far from it. The
//    camera frames the whole Dialog in one move, and moves into it at most once more, for the name typed into
//    it and the Template menu opening inside it below its button, a near Target it reaches without going
//    wide. The Cursor fades while the name is typed.
// 3. A page that changes whole: Create project closes the Dialog and routes to the new project's board
//    without a reload. The camera is wide for the board.
// 4. Changes beside an action, and a Shortcut: two tasks typed into Backlog, each added with Enter, whose
//    keycaps show. Each new card shows under the field typed into, in the same View.
// 5. Two clicks in one place with a load between: Estimate with AI, a fast-forwarded wait with its badge, the
//    estimate in the same card, a phrase of it highlighted, then Set due date on the same button. The camera
//    stays where it is across the wait, however long, rather than going wide and back in, and the Cursor's
//    short glide back to the button, away from the View's edges, moves nothing.
// 6. A drag: a new task to In progress, its box the whole board, seen wide, with where the card landed.
// 7. A scroll: down to the Activity log, which lists what was just done, seen wide.
// 8. A full page load, with `focus: false`: Settings in the sidebar is clicked wide; the slow server's wait
//    is fast-forwarded without a badge, and the account's email is blurred on both pages.
// 9. A far change: the workspace renamed and saved, with the toast at the top right, far from Save at the
//    bottom of the panel. The camera shows the Save click, then the toast; the API key stays covered.
// 10. The ending: the camera back wide on Settings, the toast still up.
//
// example.com only supplies a stable HTTPS origin: prepare() answers each of its pages with a fixture, so
// it needs no network.
export const config = {
  name: 'showcase',
  url: 'https://example.com',
  frame: { url: 'app.orbit.dev' },
  clickEffect: { draw: 'spark' },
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
  .top { display: flex; align-items: flex-start; justify-content: space-between; gap: 24px; margin-bottom: 26px }
  .primary { padding: 10px 16px; border: 0; border-radius: 10px; background: #4f46e5; color: white; font-weight: 600 }
  .primary:disabled { background: #a5b4fc; cursor: default }
  .ghost { padding: 10px 16px; border: 1px solid #e2e8f0; border-radius: 10px; background: white; font-weight: 600 }
  h1 { margin: 0 0 4px; font-size: 28px } .sub { margin: 0; color: #64748b }
  h2 { margin: 0 0 14px; font-size: 18px }
  .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 26px }
  .stat { padding: 18px; border-radius: 14px; background: white; box-shadow: 0 1px 2px #0f172a14 }
  .stat span { color: #64748b; font-size: 13px }
  .stat strong { display: block; font-size: 28px; margin-top: 4px }
  .stat em { font-style: normal; font-size: 13px; color: #059669 }
  .panel { padding: 20px; border-radius: 14px; background: white; box-shadow: 0 1px 2px #0f172a14 }
  table { width: 100%; border-collapse: collapse; font-size: 14px }
  th { text-align: left; color: #64748b; font-weight: 500; padding: 8px 6px; border-bottom: 1px solid #e2e8f0 }
  td { padding: 12px 6px; border-bottom: 1px solid #f1f5f9 }
  .pill { padding: 2px 8px; border-radius: 99px; font-size: 12px; background: #eef2ff; color: #4338ca }
  .pill.ok { background: #ecfdf5; color: #047857 }
  .crumbs { color: #64748b; font-size: 14px; margin-bottom: 4px }
  .estimate { width: 400px; flex: none }
  .estimate p { margin: 6px 0 14px; color: #334155; font-size: 14px; min-height: 42px }
  .bar { height: 8px; border-radius: 99px; background: #eef2ff; overflow: hidden; margin: -6px 0 14px; display: none }
  .bar i { display: block; height: 100%; width: 0; background: linear-gradient(90deg, #6366f1, #ec4899); transition: width 8s linear }
  .board { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; margin-bottom: 26px }
  .col { min-height: 520px; padding: 14px; border-radius: 14px; background: #eef0f6 }
  .col h3 { margin: 0 0 12px; font-size: 14px; color: #475569; display: flex; justify-content: space-between }
  .col input { width: 100%; padding: 10px 12px; margin-bottom: 10px; border: 1px dashed #94a3b8; border-radius: 10px; background: #f8fafc; font: inherit }
  .card { padding: 14px; margin-bottom: 10px; border-radius: 10px; background: white; box-shadow: 0 1px 2px #0f172a1f; cursor: grab; user-select: none }
  .card small { display: block; color: #64748b; margin-top: 4px }
  .card.ghost-drag { position: fixed; pointer-events: none; transform: rotate(2deg); box-shadow: 0 18px 40px #0f172a33; cursor: grabbing; z-index: 30 }
  .card.placeholder { opacity: .35 }
  /* While a card is held, the hand is closed wherever it is, over the card it lifted too. */
  body.dragging, body.dragging * { cursor: grabbing }
  .log div { padding: 12px 4px; border-bottom: 1px solid #f1f5f9; font-size: 14px }
  .log div small { color: #94a3b8; margin-left: 6px }
  dialog { width: 480px; padding: 28px; border: 0; border-radius: 16px; box-shadow: 0 30px 80px #0f172a55; overflow: visible }
  dialog::backdrop { background: #0f172a66 }
  dialog .sub { margin-bottom: 18px }
  dialog .field input { width: 100% }
  dialog .actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 8px }
  .field { margin-bottom: 18px } .field label { display: block; font-weight: 600; font-size: 14px; margin-bottom: 6px }
  .field input { width: 420px; padding: 10px 14px; border: 1px solid #cbd5e1; border-radius: 10px; font: inherit }
  .select { position: relative; display: inline-block } .select > button { min-width: 160px; text-align: left }
  .select ul { position: absolute; left: 0; top: 46px; margin: 0; padding: 6px; width: 180px; list-style: none; border-radius: 10px; background: white; box-shadow: 0 16px 40px #0f172a33; display: none; z-index: 10 }
  .select li { padding: 8px 10px; border-radius: 6px; cursor: pointer } .select li:hover { background: #eef2ff }
  .row { display: flex; align-items: center; justify-content: space-between; width: 560px; padding: 14px 0; border-top: 1px solid #f1f5f9 }
  .row code { padding: 6px 10px; border-radius: 8px; background: #f1f5f9; font: 13px ui-monospace, Menlo, monospace }
  .switch { width: 46px; height: 26px; border: 0; border-radius: 99px; background: #4f46e5; position: relative }
  .switch::after { content: ''; position: absolute; top: 3px; left: 23px; width: 20px; height: 20px; border-radius: 50%; background: white }
  .toast { position: fixed; top: 22px; right: 24px; display: none; padding: 14px 18px; border-radius: 12px; background: #0f172a; color: white; box-shadow: 0 16px 40px #0f172a40; z-index: 50 }
</style>`;

const sidebar = active => `<aside>
  <div class="logo"><i></i>Orbit</div>
  <a href="/" data-route class="${active === 'overview' ? 'on' : ''}">Overview</a>
  <a href="/settings" class="${active === 'settings' ? 'on' : ''}">Settings</a>
  <div class="me"><b>Ada Lovelace</b><span class="email">ada.lovelace@orbit.dev</span></div>
</aside>`;

const projects = [['Web app', 'Mira', 18, 'On track'], ['API v2', 'Kenji', 11, 'On track'], ['Billing', 'Jonas', 9, 'At risk'], ['Design system', 'Lea', 14, 'On track'], ['Docs refresh', 'Omar', 6, 'Shipped']];

const overview = `<section id="overview">
  <div class="top">
    <div><h1>Good morning, Ada</h1><p class="sub">Here is how the Orbit workspace is moving this week.</p></div>
    <button class="primary" id="new">New project</button>
  </div>
  <div class="stats">
    <div class="stat"><span>Active projects</span><strong>5</strong><em>+1 this week</em></div>
    <div class="stat"><span>Open tasks</span><strong>48</strong><em>−6 since Monday</em></div>
    <div class="stat"><span>Cycle time</span><strong>3.2 days</strong><em>−0.8 days</em></div>
    <div class="stat"><span>Deploys</span><strong>164</strong><em>+21%</em></div>
  </div>
  <div class="panel"><h2>Projects</h2>
    <table><thead><tr><th>Project</th><th>Lead</th><th>Open tasks</th><th>Status</th></tr></thead><tbody>
      ${projects.map(([name, lead, open, status]) => `<tr><td>${name}</td><td>${lead}</td><td>${open}</td><td><span class="pill${status === 'At risk' ? '' : ' ok'}">${status}</span></td></tr>`).join('')}
    </tbody></table>
  </div>
</section>`;

// The project's page, which Create project routes to: its board, an estimate beside its name, and what was done in it.
const project = `<section id="project" hidden>
  <div class="top">
    <div><div class="crumbs">Projects /</div><h1 id="p-name"></h1><p class="sub" id="p-sub"></p></div>
    <div class="panel estimate"><b>Delivery estimate</b>
      <p id="est-text">Orbit AI predicts when the project ships from the team's pace.</p>
      <div class="bar" id="bar"><i></i></div>
      <button class="primary" id="est">Estimate with AI</button>
    </div>
  </div>
  <div class="board">
    <div class="col" data-col="Backlog"><h3>Backlog <span></span></h3><input id="task" placeholder="Add a task…" aria-label="New task" autocomplete="off"><div class="card"><b>Write the brief</b><small>Ada</small></div></div>
    <div class="col" data-col="In progress"><h3>In progress <span></span></h3></div>
    <div class="col" data-col="Done"><h3>Done <span></span></h3><div class="card"><b>Kickoff call</b><small>Ada</small></div></div>
  </div>
  <div class="panel" id="activity" role="region" aria-label="Activity"><h2>Activity</h2><div class="log" id="log"></div></div>
</section>`;

// A modal dialog, centered over the Overview, with a menu of its own.
const newProject = `<dialog id="newProject" aria-labelledby="np-title"><form method="dialog">
  <h2 id="np-title">New project</h2>
  <p class="sub">Projects group the tasks, releases and people shipping them.</p>
  <div class="field"><label for="np-name">Project name</label><input id="np-name" placeholder="Mobile app" autocomplete="off"></div>
  <div class="field"><label>Template</label><div class="select"><button type="button" class="ghost" id="np-template">Blank ▾</button><ul role="listbox"><li role="option">Blank</li><li role="option">Kanban</li><li role="option">Roadmap</li></ul></div></div>
  <div class="actions"><button type="button" class="ghost" id="np-cancel">Cancel</button><button class="primary">Create project</button></div>
</form></dialog>`;

const appScript = `<script>
  const $ = s => document.querySelector(s);
  const show = path => {
    const inProject = path.startsWith('/projects/');
    $('#overview').hidden = inProject; $('#project').hidden = !inProject;
    document.querySelectorAll('[data-route]').forEach(a => a.classList.toggle('on', a.getAttribute('href') === path));
    scrollTo(0, 0);
  };
  const go = path => { history.pushState({}, '', path); show(path); };
  document.querySelectorAll('[data-route]').forEach(a => a.onclick = e => { e.preventDefault(); go(a.getAttribute('href')); });
  addEventListener('popstate', () => show(location.pathname));

  const log = text => $('#log').insertAdjacentHTML('afterbegin', '<div><b>Ada</b> ' + text + '<small>just now</small></div>');
  const counts = () => document.querySelectorAll('.col').forEach(c => c.querySelector('h3 span').textContent = c.querySelectorAll('.card:not(.ghost-drag)').length);
  counts();

  const np = $('#newProject'), npList = np.querySelector('.select ul');
  $('#new').onclick = () => { $('#np-name').value = ''; np.showModal(); };
  $('#np-template').onclick = () => npList.style.display = npList.style.display === 'block' ? 'none' : 'block';
  npList.querySelectorAll('li').forEach(li => li.onclick = () => { $('#np-template').textContent = li.textContent + ' ▾'; npList.style.display = 'none'; });
  $('#np-cancel').onclick = () => np.close();
  np.querySelector('form').onsubmit = () => {
    const name = $('#np-name').value.trim(), template = $('#np-template').textContent.replace(' ▾', '');
    $('#p-name').textContent = name; $('#p-sub').textContent = template + ' · created just now by Ada';
    log('created ' + name);
    go('/projects/' + name.toLowerCase().replace(/\\W+/g, '-'));
  };
  show(location.pathname);

  // Enter adds the task typed in Backlog's field, under the field, which keeps focus for the next.
  $('#task').onkeydown = e => {
    const title = e.target.value.trim(); if (e.key !== 'Enter' || !title) return;
    e.target.insertAdjacentHTML('afterend', '<div class="card"><b>' + title + '</b><small>Ada</small></div>');
    e.target.value = ''; log('added ' + title); counts();
  };

  // The estimate loads in the card, then the same button sets the due date it gives.
  $('#est').onclick = () => {
    const button = $('#est');
    if (button.dataset.due) { button.textContent = '✓ Due ' + button.dataset.due; button.disabled = true; log('set the due date to ' + button.dataset.due); return; }
    button.disabled = true; button.textContent = 'Estimating…';
    $('#bar').style.display = 'block'; requestAnimationFrame(() => requestAnimationFrame(() => $('#bar i').style.width = '100%'));
    setTimeout(() => {
      $('#bar').style.display = 'none';
      $('#est-text').textContent = $('#p-name').textContent + ' ships in about 6 days, by Dec 22, at the team’s current pace.';
      button.dataset.due = 'Dec 22'; button.textContent = 'Set due date'; button.disabled = false;
    }, 8000);
  };

  // Cards drag between columns with the pointer.
  let drag = null;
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
    if (col && col !== drag.card.closest('.col')) { col.append(drag.card); log('moved ' + drag.card.querySelector('b').textContent + ' to ' + col.dataset.col); }
    drag.card.classList.remove('placeholder'); drag.ghost.remove(); drag = null; document.body.classList.remove('dragging'); counts();
  });
</script>`;

const app = `<!doctype html><title>Orbit</title>${css}<div class="app">${sidebar('overview')}<main>${overview}${project}</main></div>${newProject}${appScript}`;

const settings = `<!doctype html><title>Settings · Orbit</title>${css}<div class="app">${sidebar('settings')}<main>
  <h1>Workspace settings</h1><p class="sub" style="margin-bottom:22px">Changes apply to everyone in the workspace.</p>
  <div class="panel" style="max-width:640px">
    <div class="field"><label for="name">Workspace name</label><input id="name" value="Orbit Labs" autocomplete="off"></div>
    <div class="row"><div><b>API key</b><br><small style="color:#64748b">For scripts that call the Orbit API.</small></div><code class="key">sk_live_51Hq8ZtLkq2Xw9vR7mPq</code></div>
    <div class="row"><div><b>Weekly digest</b><br><small style="color:#64748b">Email a summary every Monday.</small></div><button class="switch" role="switch" aria-checked="true" aria-label="Weekly digest"></button></div>
    <div class="row"><div><b>Members</b><br><small style="color:#64748b">Everyone who can see the workspace.</small></div><span>7 people</span></div>
    <div style="margin-top:18px"><button class="primary" id="save">Save changes</button></div>
  </div>
</main></div>
<div class="toast" role="status" id="toast">✓ Workspace renamed to <b id="saved"></b></div>
<script>
  const $ = s => document.querySelector(s);
  $('#save').onclick = () => { $('#saved').textContent = $('#name').value; $('#toast').style.display = 'block'; };
</script>`;

const pages = { '/': app, '/projects/mobile-app': app, '/settings': settings };
// Milliseconds the server takes for each page, so the full load to Settings shows as a wait.
const delays = { '/settings': 2500 };

const center = box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

export async function prepare(page) {
  await page.context().route('https://example.com/**', async route => {
    const path = new URL(route.request().url()).pathname, body = pages[path];
    if (delays[path]) await new Promise(resolve => setTimeout(resolve, delays[path]));
    return body ? route.fulfill({ contentType: 'text/html; charset=utf-8', body }) : route.fulfill({ status: 404 });
  });
  await page.goto('https://example.com/');
  await page.locator('#new').waitFor();
}

export async function run(d) {
  const page = d.page;
  // Masks first, so they cover the Take from its first frame: the account's email, blurred on every page, and
  // the API key Settings shows, covered from the moment it loads.
  await d.mask(page.locator('.email'));
  await d.mask(page.locator('.key'), { effect: 'cover', color: '#1e293b' });
  // 1. The opening.
  await d.at(1.5);

  // 2. A Dialog: name the project and pick its Template from the menu inside the Dialog.
  await d.click(page.getByRole('button', { name: 'New project' }));
  const dialog = page.getByRole('dialog', { name: 'New project' });
  await d.type(dialog.getByLabel('Project name'), 'Mobile app');
  await d.click(dialog.getByRole('button', { name: /^Blank/ }));
  await d.click(dialog.getByRole('option', { name: 'Kanban' }));
  await d.wait(400);

  // 3. A page that changes whole: the Dialog closes on the new project's board.
  await d.click(dialog.getByRole('button', { name: 'Create project' }));
  await dialog.waitFor({ state: 'hidden' });
  const heading = page.getByRole('heading', { name: 'Mobile app' });
  await heading.waitFor();
  const projectName = (await heading.textContent()).trim();
  const template = await page.locator('#p-sub').textContent();
  if (!template.startsWith('Kanban')) throw new Error(`The project reads "${template}"`);
  await d.wait(800);

  // 4. Changes beside an action, and a Shortcut: two tasks, each added with Enter under the field.
  const task = page.getByRole('textbox', { name: 'New task' });
  const backlog = page.locator('.col[data-col=Backlog]');
  await d.type(task, 'Design onboarding');
  await d.press('Enter', { name: 'Add task' });
  await d.type(task, 'Push notifications');
  await d.press('Enter', { name: 'Add task' });
  const backlogTasks = await backlog.locator('.card b').allTextContents();
  if (backlogTasks.join() !== 'Push notifications,Design onboarding,Write the brief') throw new Error(`Backlog holds ${backlogTasks.join(', ')}`);
  await d.wait(1200);

  // 5. Two clicks in one place with a load between: the estimate, then its due date, on the same button.
  const estimate = page.locator('#est'), setDueDate = page.getByRole('button', { name: 'Set due date' });
  await d.click(estimate);
  await d.fastForward(() => setDueDate.waitFor(), { rate: 4, badge: true });
  const daysHighlight = await d.mask(page.locator('#est-text'), { effect: 'highlight', text: 'about 6 days' });
  await d.wait(3000);
  daysHighlight.end();
  await d.click(setDueDate);
  const due = (await estimate.textContent()).trim();
  if (due !== '✓ Due Dec 22') throw new Error(`The estimate's button reads "${due}"`);
  await d.wait(1500);

  // 6. A drag: Design onboarding to In progress.
  const card = backlog.locator('.card', { hasText: 'Design onboarding' });
  const inProgress = page.locator('.col[data-col="In progress"]'), inProgressBox = await inProgress.boundingBox();
  // Dropped 120 CSS px below the column's top, under its heading.
  await d.drag(center(await card.boundingBox()), { x: inProgressBox.x + inProgressBox.width / 2, y: inProgressBox.y + 120 });
  if (await inProgress.locator('.card', { hasText: 'Design onboarding' }).count() !== 1) throw new Error('Design onboarding did not move to In progress');
  await d.wait(1200);

  // 7. A scroll: down to the Activity log, which lists all of it.
  await d.scroll(page.getByRole('region', { name: 'Activity' }), { block: 'end' });
  const activity = await page.locator('#log div').count();
  if (activity !== 5) throw new Error(`Activity lists ${activity} entries`);
  await d.wait(2200);

  // 8. A full page load to Settings, clicked wide, whose server is slow.
  await d.click(page.getByRole('link', { name: 'Settings' }), { focus: false });
  await d.fastForward(() => page.getByRole('heading', { name: 'Workspace settings' }).waitFor(), { badge: false });
  await d.wait(600);

  // 9. A far change: rename the workspace and save; the toast shows at the top right.
  await d.type(page.getByLabel('Workspace name'), 'Orbit Studio', { replace: true });
  await d.wait(400);
  await d.click(page.getByRole('button', { name: 'Save changes' }));
  const toast = page.getByRole('status');
  await toast.waitFor();
  const toastText = (await toast.textContent()).trim();
  if (!toastText.includes('Orbit Studio')) throw new Error(`The toast says "${toastText}"`);
  await d.wait(3000);

  await d.wait(2000); // 10. The ending, wide.
  return { project: projectName, backlog: backlogTasks, due, activity, toast: toastText };
}
