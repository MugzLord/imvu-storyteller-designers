import { parseAnnouncement } from './import.js';
import { contributionColumns, contributions } from './contributions.js';
import { activityChanges, activityDate, activityIcon, activityType } from './activity.js';

const $ = (id) => document.getElementById(id);
const detail = $('detail'), detailBody = $('detail-body'), viewer = $('viewer'), stage = $('stage'), fullImage = $('full-image');
const awaitingSecond = 'Awaiting Second Approval';

const statuses = ['Available', 'In Progress', 'Submitted', awaitingSecond, 'Revision Required', 'Partially Approved', 'Approved', 'Rejected', 'Completed'];
const colors = ['#64748b', '#b77915', '#8055b2', '#5354a1', '#c04b50', '#168d9b', '#287d59', '#a82c39', '#20375c'];

const formats = { DTOD: [['DTOD Image', 1024, 1024]], 'Shopping Guide': [['Banner', 960, 250], ['Square Image', 1024, 1024], ['Instagram Story', 1080, 1920]] };
const months = Array.from({ length: 12 }, (_, index) => new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2020, index, 1))));
const icons = {
  DTOD: 'M4 6h16M4 12h16M4 18h16', 'Shopping Guide': 'M5 8h14l1 13H4L5 8m4 0V5a3 3 0 0 1 6 0v3',
  Dashboard: 'M4 20V4m0 16h16M9 16v-5m5 5V7m5 9V3', Photos: 'M3 4h18v16H3zM3 16l6-6 5 5 3-3 4 4',
  'Activity Log': 'M2 12h5l3-8 4 16 3-8h5', Admin: 'M3 6h18M3 12h18M3 18h18M8 3v6m8 0v6m-6 0v6',
};
const columns = [['Item', 'id'], ['Theme Name', 'theme'], ['Week', 'week'], ['Deadline', 'deadline'],
  ['Designer / Storyteller', 'designerName'], ['Date Assigned', 'assigned'], ['Status', 'status'], ['Photo', 'photo'], ['Reviewer’s Comment', 'comment']];
const sortableColumns = columns.slice(1);
const text = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const isoToday = () => new Date().toISOString().slice(0, 10);
const mediaUrl = (id, image, download = false) => `/api/image?assignment=${encodeURIComponent(id)}&id=${encodeURIComponent(image)}${download ? '&download=1' : ''}`;
const button = (label, action, extras = '') => `<button type="button" data-action="${action}" ${extras}>${label}</button>`;
const adminActions = (buttons) => buttons ? `<span class="desktop-actions">${buttons}</span><details class="mobile-only admin-actions"><summary>Admin Actions</summary><div>${buttons}</div></details>` : '';
const option = (value, label, selected) => `<option value="${text(value)}"${value === selected ? ' selected' : ''}>${text(label)}</option>`;
const pill = (status) => `<span class="pill" style="--c:${colors[statuses.indexOf(status)] || '#69798c'}">${text(status)}</span>`;
const periodName = (period) => `${months[Number(period.slice(5)) - 1]} ${period.slice(0, 4)}`;
const shortDate = (value) => {
  const date = /^\d{4}-(0[1-9]|1[0-2])-(\d{2})$/.exec(value);
  return date ? `${date[2]} ${months[Number(date[1]) - 1].slice(0, 3)}` : '—';
};
const active = (row) => row.assets.filter((image) => image.current);
const latest = (asset) => asset?.reviews.filter((review) => review.version === asset.current?.id && review.comment).at(-1)?.comment || '';
const rowComment = (row) => active(row).map(latest).filter(Boolean).at(-1) || '';
const firstAsset = (row) => active(row)[0]?.current;
const avatar = (user) => user?.avatar ? `<img class="avatar" src="${text(user.avatar)}" alt="">` : '';

let model, page = 'DTOD', search = '', statusFilter = 'Active', sort = 'week', ascending = true, tableRows = [];
let modal = null, busy = false, refreshId = 0, activityId = 0, importPreview, zoom = 1, drag;
let publicationRequest;
let events = [], moreEvents = false;
const savedFilters = new Map();
const me = () => model.user;
const has = (permission) => me().role === 'Admin' && me().permissions.includes(permission);
const rowById = (id) => model?.rows.find((row) => row.id === id);
const userById = (id) => model.users.find((user) => user.id === id);

class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

async function api(query = '', input, raw = false) {
  const response = await fetch('/api/data' + query, input === undefined ? { cache: 'no-store' } : {
    method: 'POST', headers: { 'content-type': raw ? 'application/octet-stream' : 'application/json' }, body: raw ? input : JSON.stringify(input),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error || 'Request failed. Try again.', response.status);
  return data;
}

const DENIED_LINES = [
  "The bouncer checked the list twice. You're not on it.",
  'This door only opens for designers. It ignored your knock politely.',
  'Access denied. The paintbrushes have unionised. 🖌️',
  'Lovely of you to visit. Sadly, the velvet rope says no.',
  "No designer role, no entry. Even with that outfit. 💅",
];
function showDenied() {
  showWelcome('', false);
  $('signin-panel').hidden = true;
  $('denied').hidden = false;
  $('denied-line').textContent = DENIED_LINES[Math.floor(Math.random() * DENIED_LINES.length)];
}
const isDenied = (error) => error?.status === 403 && /only for designers|does not have access/.test(error.message || '');

function showWelcome(message, allowSignIn = true) {
  model = null;
  if (viewer.open) viewer.close();
  if (detail.open) detail.close();
  $('hub').hidden = true;
  $('welcome').hidden = false;
  $('denied').hidden = true;
  $('signin-panel').hidden = false;
  $('signin-status').textContent = message;
  $('signin-link').hidden = !allowSignIn;
}

function report(error) {
  if (isDenied(error)) return showDenied();
  if (error.status === 401 || error.status === 403 && /Discord|member/.test(error.message)) return showWelcome(error.message);
  const target = detail.open ? $('detail-status') : $('connection');
  target.textContent = error.message;
  target.dataset.error = 'true';
  target.hidden = false;
}

async function refresh({ renderPage = true, reminders = false } = {}) {
  const request = ++refreshId;
  const next = await api(reminders ? '?reminders=1' : '');
  if (request !== refreshId) return;
  const initial = !model;
  const changed = JSON.stringify(model) !== JSON.stringify(next);
  const updatedPeriod = model?.period !== next.period;
  const changedAuditAccess = (model?.user.role === 'Admin') !== (next.user.role === 'Admin');
  model = next;
  $('hub').hidden = false;
  $('welcome').hidden = true;
  $('connection').hidden = true;
  if (initial) {
    let saved = '';
    try {
      saved = window.sessionStorage.getItem(publicationReturnKey) || '';
      window.sessionStorage.removeItem(publicationReturnKey);
    } catch {}
    if (!openPublication(publicationTarget(window.location.search) || publicationTarget(saved))) go('DTOD');
    // Opened from the Volunteers Hub "To review" list: go straight to that assignment's review window.
    const reviewId = new URLSearchParams(window.location.search).get('review');
    if (reviewId && /^[A-Za-z0-9-]{1,80}$/.test(reviewId)) {
      try { window.history.replaceState(null, '', '/design/'); } catch {}
      const target = rowById(reviewId);
      if (target) {
        const board = (model.boards || []).find((item) => item.id === target.board || item.name === target.module);
        const pageName = target.module === 'Shopping Guide' || board?.id === 'shopping' ? 'Shopping Guide' : 'DTOD';
        if (/^\d{4}-(0[1-9]|1[0-2])$/.test(target.period || '')) go(pageName, { ...defaults(), year: target.period.slice(0, 4), month: target.period.slice(5) });
        setTimeout(() => viewAssignment(reviewId), 0);
      }
    }
  }
  else if (page === 'Admin' && me().role !== 'Admin') { if (detail.open) detail.close(); go('DTOD'); }
  else if (page === 'Activity Log' && changedAuditAccess) {
    if (modal?.type === 'activity') detail.close();
    events = [];
    moreEvents = false;
    render();
  }
  else if (renderPage && changed) {
    if (updatedPeriod && page === 'Dashboard') savedFilters.delete(page);
    render({ activity: false });
  }
  drawNotifications();
}

const filters = () => Object.fromEntries(['year', 'month', 'activity', 'photo-user'].map((id) => [id, $(id).value]));
const defaults = () => ({ year: model.period.slice(0, 4), month: model.period.slice(5), activity: 'all', 'photo-user': 'all' });
function setupFilters(chosen = filters()) {
  const years = [...new Set([model.period.slice(0, 4), ...model.rows.map((row) => row.period.slice(0, 4)), chosen.year].filter((year) => /^\d{4}$/.test(year)))].sort();
  $('year').innerHTML = option('all', 'All years', chosen.year) + years.map((year) => option(year, year, chosen.year)).join('');
  $('month').innerHTML = option('all', 'All months', chosen.month) + months.map((month, index) => option(String(index + 1).padStart(2, '0'), month, chosen.month)).join('');
  $('activity').innerHTML = option('all', 'All Activities', chosen.activity) + model.boards.map((board) => option(board.id, board.name, chosen.activity)).join('');
  const designers = new Map(model.rows.filter((row) => row.designerId || row.designerName).map((row) => [row.designerId || `legacy:${row.designerName}`, row.designerName]));
  $('photo-user').innerHTML = option('all', 'All Users', chosen['photo-user']) + [...designers].sort((left, right) => left[1].localeCompare(right[1]))
    .map(([id, name]) => option(id, name, chosen['photo-user'])).join('');
  $('year').hidden = $('month').hidden = ['Dashboard', 'Photos', 'Admin'].includes(page);
  $('activity').hidden = !['Photos', 'Activity Log', 'All Themes'].includes(page);
  $('photo-user').hidden = page !== 'Photos';
  $('page-toolbar').hidden = ['Dashboard', 'Admin'].includes(page);
  for (const item of $('page-toolbar').querySelectorAll('button')) item.hidden = page === 'Photos';
}

function go(next, chosen) {
  if (next === 'Admin' && me().role !== 'Admin') return;
  if ($('year').options.length) savedFilters.set(page, filters());
  page = next; search = ''; statusFilter = 'Active'; sort = 'week'; ascending = true;
  setupFilters(chosen || savedFilters.get(page) || defaults());
  render();
}

const publicationReturnKey = 'theme-publication-return';
const publicationUrl = ({ board, period }) => '/design/?' + new URLSearchParams({ board, period });
function publicationTarget(search) {
  const query = new URLSearchParams(search);
  const board = query.get('board'), period = query.get('period');
  return ['dtod', 'shopping'].includes(board) && /^\d{4}-(0[1-9]|1[0-2])$/.test(period) ? { board, period } : null;
}

function openPublication(target) {
  if (!target) return false;
  const { board, period } = target;
  const page = board === 'dtod' ? 'DTOD' : board === 'shopping' ? 'Shopping Guide' : '';
  if (!page || !/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return false;
  go(page, { ...defaults(), year: period.slice(0, 4), month: period.slice(5) });
  return true;
}

function selected() {
  const choice = filters();
  return model.rows.filter((row) => {
    if (page === 'Dashboard') return row.period === model.period;
    if (page === 'Photos') return (choice.activity === 'all' || row.board === choice.activity) &&
      (choice['photo-user'] === 'all' || (row.designerId || `legacy:${row.designerName}`) === choice['photo-user']);
    return (choice.year === 'all' || row.period.startsWith(choice.year + '-')) && (choice.month === 'all' || row.period.endsWith('-' + choice.month)) &&
      (page === 'All Themes' ? choice.activity === 'all' || row.board === choice.activity : row.module === page);
  });
}

function render({ activity = true } = {}) {
  setupFilters();
  $('profile').innerHTML = `${avatar(me()) || `<span class="avatar mobile-only profile-fallback" aria-hidden="true">${text(me().name?.[0] || 'P')}</span>`}<span class="profiletext">${text(me().name)} · ${text(me().role)}</span>`;
  $('profile').setAttribute('aria-label', `${me().name} · ${me().role} · My profile`);
  $('navigation').innerHTML = Object.entries(icons).filter(([name]) => name !== 'Admin' || me().role === 'Admin').map(([name, icon]) =>
    button(`<span class="navicon"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icon}"/></svg></span><span class="navtext">${name}</span>`, 'nav',
      `data-value="${name}" class="${name === page ? 'active' : ''}" title="${name}" aria-label="${name}" ${name === page ? 'aria-current="page"' : ''}`)).join('');
  $('heading').textContent = page;
  $('subtitle').textContent = page === 'Dashboard' ? `${periodName(model.period)} · Current reporting period` :
    page === 'Photos' ? 'Browse submitted images by designer and activity.' : page === 'Activity Log' ? '' : 'Manage and review creative assignments';
  if (page === 'Dashboard') return renderDashboard();
  if (page === 'Photos') return renderGallery();
  if (page === 'Activity Log') { if (activity) loadActivity().catch(report); return; }
  if (page === 'Admin') return renderAdmin();
  const input = $('table-search');
  const focus = input && document.activeElement === input ? [input.selectionStart, input.selectionEnd] : null;
  $('content').innerHTML = `<section class="panel board-panel"><div class="toolbar board-toolbar" style="margin-top:0">
    <input id="table-search" aria-label="Search themes or designers" placeholder="Search themes or designers" value="${text(search)}">
    <select id="table-status" aria-label="Status">${['Active', 'Completed', 'All', ...statuses.filter(item => item !== 'Completed')].map(item => option(item, item === 'Active' ? 'Active assignments' : item === 'All' ? 'All assignments' : item, statusFilter)).join('')}</select>
    <select id="mobile-sort" class="mobile-only" aria-label="Sort assignments">${sortableColumns.flatMap(([label, key]) => [option(`${key}:asc`, `${label} ↑`), option(`${key}:desc`, `${label} ↓`)]).join('')}</select><div class="spacer"></div>
    ${adminActions((me().owner ? button('Users &amp; Permissions', 'manage-users') : '') + (has('import') ? button('Import assignments', 'import') : '') + (has('create') ? button('+ Add theme', 'create', 'class="primary"') : ''))}
    </div><div class="scroll desktop-table" id="table"></div><div class="mobile-only board-cards" id="board-cards"></div></section>`;
  renderTable();
  if (focus) { $('table-search').focus(); $('table-search').setSelectionRange(...focus); }
}

function imageButton(row, image, styleClass, lazy = true) {
  return button(`<img class="${styleClass}" src="${mediaUrl(row.id, image.id)}" alt="${text(`${row.theme} artwork`)}" ${lazy ? 'loading="lazy"' : ''}>`, 'view-image',
    `class="image-button" data-id="${text(row.id)}" data-value="${text(image.id)}" aria-label="View full artwork: ${text(row.theme)}"`);
}

const formLink = (row) => row.status === 'Approved' && row.form ? `<a class="link-button primary" href="${text(row.form)}" target="_blank" rel="noopener noreferrer">Submit Official Form ↗</a>` : '';
function assignmentCard(row, index) {
  return button(`<span class="assignment-card-title"><span class="muted">#${index + 1}</span> <b>${text(row.theme)}</b></span>
    <span class="assignment-card-meta"><span><b>Week</b> ${text(row.week || '—')}</span><span><b>Deadline</b> ${shortDate(row.deadline)}</span></span>
    <span class="assignment-card-meta"><span><b>Designer</b> ${text(row.designerName || 'Unassigned')}</span><span>${pill(row.status)}</span></span>`,
    'view', `class="assignment-card" data-id="${text(row.id)}" aria-haspopup="dialog"`);
}

function renderTable() {
  const key = (row) => sort === 'comment' ? rowComment(row) : sort === 'photo' ? firstAsset(row)?.name : row[sort];
  tableRows = selected().filter((row) => (statusFilter === 'All' || (statusFilter === 'Active' ? row.status !== 'Completed' : row.status === statusFilter)) &&

    [row.theme, row.designerName].some((value) => value?.toLowerCase().includes(search.toLowerCase())))
    .sort((left, right) => String(key(left) ?? '').localeCompare(String(key(right) ?? ''), undefined, { numeric: true }) * (ascending ? 1 : -1));
  $('mobile-sort').value = `${sort}:${ascending ? 'asc' : 'desc'}`;
  $('board-cards').innerHTML = tableRows.map(assignmentCard).join('') || '<p>No assignments match these filters.</p>';
  $('table').innerHTML = `<table><thead><tr>${columns.map(([label, value]) => value === 'id' ? `<th class="item-column">${label}</th>` :
    `<th ${sort === value ? `aria-sort="${ascending ? 'ascending' : 'descending'}"` : ''}>${button(`${label} ↕`, 'sort', `class="table-sort" data-value="${value}"`)}</th>`).join('')}<th>Action</th></tr></thead><tbody>
    ${tableRows.map((row, index) => { const image = firstAsset(row); return `<tr><td>${index + 1}</td>
      <td class="wrap theme-cell"><b>${text(row.theme)}</b><br><span class="muted">${text(row.module)} · ${text(periodName(row.period))}</span></td>
      <td>${text(row.week || '—')}</td><td>${shortDate(row.deadline)}</td>
      <td><span class="identity">${avatar(userById(row.designerId))}${text(row.designerName || '—')}</span></td><td>${shortDate(row.assigned)}</td><td>${pill(row.status)}</td>
      <td>${image ? imageButton(row, image, 'thumb') : '—'}</td><td class="wrap review-cell">${text(rowComment(row) || '—')}</td>
      <td>${button('View', 'view', `data-id="${text(row.id)}"`)} ${formLink(row)}</td></tr>`; }).join('') || `<tr><td colspan="${columns.length + 1}">No assignments match these filters.</td></tr>`}</tbody></table>`;
}

function formatAnnouncement(content) {
  const source = String(content || '').replace(/\r\n?/g, '\n');

  const inline = (line) => {
    const parts = line.split(/(https?:\/\/[^\s<>]+)/gi);

    return parts.map((part, index) => {
      if (index % 2 === 1) {
        return `<a href="${text(part)}"
          target="_blank"
          rel="noopener noreferrer">${text(part)}</a>`;
      }

      return text(part)
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/__(.+?)__/g, '<u>$1</u>')
        .replace(/~~(.+?)~~/g, '<s>$1</s>')
        .replace(/\*([^*]+)\*/g, '<em>$1</em>');
    }).join('');
  };

  return source.split('\n').map(line => {
    if (/^###\s/.test(line))
      return `<h5>${inline(line.slice(4))}</h5>`;

    if (/^##\s/.test(line))
      return `<h4>${inline(line.slice(3))}</h4>`;

    if (/^#\s/.test(line))
      return `<h3>${inline(line.slice(2))}</h3>`;

    if (/^[-*]\s/.test(line))
      return `<div class="announcement-bullet">
        • ${inline(line.slice(2))}
      </div>`;

    return line.trim()
      ? `<div>${inline(line)}</div>`
      : '<div class="announcement-space"></div>';
  }).join('');
}
function announcementEditor(id = '') {
  const item = (model.announcements || [])
    .find(entry => entry.id === id);

  showDialog({ type: 'announcement' }, `
    <h2 id="detail-title">${item ? 'Edit Announcement' : 'New Announcement'}</h2>

    <form class="form-grid" data-form="announcement">
      <input type="hidden" name="id"
        value="${text(item?.id || '')}">

      <label>Title
        <input name="title" required maxlength="200"
          value="${text(item?.title || '')}">
      </label>

      <label>Category
        <select name="category">
          ${['General', 'DTOD', 'Shopping Guide']
            .map(category => option(
              category,
              category,
              item?.category || 'General'
            )).join('')}
        </select>
      </label>

      <label>Announcement
        <textarea name="content" required
          rows="12" maxlength="75000"
          placeholder="Write or paste your announcement here..."
        >${text(item?.content || '')}</textarea>
      </label>

      ${!item ? `
        <label class="announcement-checkbox">
          <input type="checkbox" name="pinned">
          Pin this announcement
        </label>
      ` : ''}

      <div class="announcement-actions">
        <button type="submit">
          ${item ? 'Save Changes' : 'Publish Announcement'}
        </button>
      </div>
    </form>
  `);
}
function renderArchivedAnnouncements() {
  if (me().role !== 'Admin') return '';

  const items = (model.announcements || [])
    .filter(item => item.archived);

  return `
    <details class="archived-announcements">
      <summary>
        Archived Announcements (${items.length})
      </summary>

      ${items.map(item => `
        <article class="announcement-card archived">
          <div class="announcement-meta">
            <span class="announcement-category">
              ${text(item.category)}
            </span>
          </div>

          <h3>${text(item.title)}</h3>

          <p class="muted">
            ${text(item.authorName)} ·
            ${shortDate(String(item.createdAt).slice(0, 10))}
          </p>

          <div class="announcement-body">
            ${formatAnnouncement(item.content)}
          </div>

          <div class="announcement-actions">
            ${button('Restore', 'announcement-archive',
              `data-id="${text(item.id)}"`)}
            ${button('Delete', 'announcement-delete',
              `data-id="${text(item.id)}"`)}
          </div>
        </article>
      `).join('') || `
        <p class="muted">No archived announcements.</p>
      `}
    </details>
  `;
}
function renderAnnouncements() {
  const admin = me().role === 'Admin';
  const items = (model.announcements || [])
    .filter(item => !item.archived);

  return `
    <section class="panel announcements-panel">
      <div class="announcement-heading">
        <div>
          <h2>Announcements</h2>
          <p class="muted">
            Latest updates from the Storytellers team.
          </p>
        </div>
        ${admin ? button(
          '+ New Announcement',
          'announcement-create'
        ) : ''}
      </div>

      ${items.map(item => `
        <article class="announcement-card
          ${item.pinned ? 'announcement-pinned' : ''}"
          id="announcement-${text(item.id)}">

          <div class="announcement-meta">
            <span class="announcement-category">
              ${text(item.category)}
            </span>
            ${item.pinned
              ? '<span class="announcement-pin">Pinned</span>'
              : ''}
          </div>

          <h3>${text(item.title)}</h3>

          <div class="announcement-author">
            ${avatar(userById(item.authorId))}
            <strong>${text(item.authorName)}</strong>
            <span class="muted">
              ${shortDate(String(item.createdAt).slice(0, 10))}
            </span>
          </div>

          <div class="announcement-body">
            ${formatAnnouncement(item.content)}
          </div>

          ${admin ? `
            <div class="announcement-actions">
              ${button('Edit', 'announcement-edit',
                `data-id="${text(item.id)}"`)}
              ${button(
                item.pinned ? 'Unpin' : 'Pin',
                'announcement-pin',
                `data-id="${text(item.id)}"`
              )}
              ${button('Archive', 'announcement-archive',
                `data-id="${text(item.id)}"`)}
              ${button('Delete', 'announcement-delete',
                `data-id="${text(item.id)}"`)}
            </div>
          ` : ''}
        </article>
      `).join('') || `
        <div class="announcement-empty">
          <h3>No announcements yet</h3>
          <p>New updates will appear here.</p>
        </div>
      `}
    </section>
  `;
}
function renderUpcomingDeadlines(rows) {
  const today = isoToday();
  const groups = new Map();

  rows.forEach(row => {
    if (!row.deadline ||
        row.deadline < today ||
        ['Approved', 'Completed'].includes(row.status)) return;

    const key = `${row.module}|${row.deadline}`;

    if (!groups.has(key)) {
      groups.set(key, {
        module: row.module,
        deadline: row.deadline,
        total: 0
      });
    }

    groups.get(key).total++;
  });

  const upcoming = [...groups.values()]
    .sort((a, b) =>
      a.deadline.localeCompare(b.deadline)
    ).slice(0, 6);

  return `
    <section class="panel upcoming-deadlines">
      <h2>Upcoming Deadlines</h2>
      ${upcoming.map(item => `
        <div class="deadline-row">
          <div>
            <strong>${text(item.module)}</strong>
            <div class="muted">
              ${item.total} outstanding
              ${item.total === 1 ? 'theme' : 'themes'}
            </div>
          </div>
          <span class="deadline-date">
            ${shortDate(item.deadline)}
          </span>
        </div>
      `).join('') || `
        <p class="muted">No upcoming deadlines.</p>
      `}
    </section>
  `;
}
function renderDashboard() {
  const rows = selected();
  const count = (items, status) => items.filter((row) => row.status === status).length;
  const pending = (items) => items.filter((row) => ['Submitted', awaitingSecond].includes(row.status) || row.pending).length;
  const bar = (value, total, color = '#426399') => `<div class="bar"><i style="background:${color};width:${total ? 100 * value / total : 0}%"></i></div>`;
  const { people, totals, contributors } = contributions(rows, model.period);
  $('content').innerHTML = `     ${renderAnnouncements()} ${renderArchivedAnnouncements()}     <div class="cards dashboard-summary">${['Total Themes', 'Available', 'In Progress', 'Approved', 'Completed'].map((status, index) => button(`${status}<b>${index ? count(rows, status) : rows.length}</b>`, 'dashboard-filter',
    `class="card" style="--c:${colors[statuses.indexOf(status)] || '#20375c'}" data-value="${index ? status : 'All'}"`)).join('')}</div>
    ${renderUpcomingDeadlines(rows)}  <details class="dashboard-details">   <summary>Detailed Statistics & Team Contributions</summary>   <div class="dashboard-details-content">  <div class="split"><section class="panel"><h2>Assignment status breakdown</h2>${statuses.map((status, index) => `<p>${status} · ${count(rows, status)}</p>${bar(count(rows, status), rows.length, colors[index])}`).join('')}</section>
    <section class="panel"><h2>Current month by activity</h2>${['DTOD', 'Shopping Guide'].map((module) => { const items = rows.filter((row) => row.module === module); return `<p>${module} · ${count(items, 'Approved') + count(items, 'Completed')} finalised / ${items.length} themes · ${pending(items)} pending review</p>${bar(count(items, 'Approved') + count(items, 'Completed'), items.length)}`; }).join('')}
    </section></div>
    <section class="panel"><h2>Team Contributions</h2><p class="muted">Celebrating our creative progress together.</p>
    <div class="cards contribution-cards">${[['Designs Approved', totals.approved], ['Works in Progress', totals.creating], ['Contributors', contributors]]
      .map(([label, total]) => `<div class="card" style="--c:#20375c">${label}<b>${total}</b></div>`).join('')}</div>
    <div class="scroll desktop-table"><table><thead><tr><th>Designer / Storyteller</th>${contributionColumns.map(([, label]) => `<th>${label}</th>`).join('')}</tr></thead>
    <tbody>${people.map(({ name, counts }) => `<tr><td><b>${text(name)}</b></td>${contributionColumns.map(([key]) => `<td>${counts[key] || 0}</td>`).join('')}</tr>`).join('') ||
      '<tr><td colspan="7">No contributions this month yet.</td></tr>'}</tbody></table></div>
    <div class="mobile-only team-cards">${people.map(({ name, counts }) => `<article><h3>${text(name)}</h3><dl>${contributionColumns.map(([key, label]) =>
      `<div><dt>${label}</dt><dd>${counts[key] || 0}</dd></div>`).join('')}</dl></article>`).join('') || '<p>No contributions this month yet.</p>'}</div></section>     </div>     </details>`;
}

function renderGallery() {
  const images = selected().flatMap((row) => active(row).filter((asset) => asset.status !== 'Draft').map((asset) => `<div>${imageButton(row, asset.current, '')}
    <b>${text(row.theme)}</b><br><span class="muted">${text(asset.format)} · ${text(row.designerName)}</span><br>${pill(asset.status)}</div>`));
  $('content').innerHTML = `<section class="panel gallery">${images.join('') || '<p>No submitted photos match these filters.</p>'}</section>`;
}

async function loadActivity(append = false) {
  const request = ++activityId;
  const choice = filters();
  const query = new URLSearchParams({ activity: '1', year: choice.year, month: choice.month, board: choice.activity });
  if (append && events.length) { query.set('before', events.at(-1).at); query.set('cursor', events.at(-1).id); }
  else $('content').innerHTML = '<section class="panel"><p role="status">Loading activity…</p></section>';
  const result = await api('?' + query);
  if (request !== activityId || page !== 'Activity Log') return;
  events = append ? [...events, ...result] : result;
  moreEvents = result.length === 100;
  renderEvents();
}

function renderEvents() {
  let last = '';
  $('content').innerHTML = `<div id="eventlist">${events.map((entry, index) => {
    const date = new Date(entry.at);
    const heading = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).toUpperCase();
    const group = heading === last ? '' : `<div class="eventdate">${heading}</div>`;
    last = heading;
    const entryDetail = entry.detail;
    return `${group}<button type="button" class="event" data-action="activity-details" data-value="${index}" aria-haspopup="dialog">${eventIcon(entry.action)}
      <span class="event-details"><b>${text(userById(entry.actor)?.name || entry.name)}</b> · ${text(eventAction(entryDetail.text))}${entryDetail.theme ? `<br><span class="muted">${text(entryDetail.theme)}</span>` : ''}</span>
      <time class="eventtime" datetime="${text(date.toISOString())}">${eventTime(date)}</time></button>`;
  }).join('') || '<p>No activity recorded for these filters.</p>'}</div>${moreEvents ? button('Load older activity', 'more-activity') : ''}`;
}

const eventTime = (date) => date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const eventAction = (value) => value ? value[0].toUpperCase() + value.slice(1) : '';
const eventIcon = (action) => `<span class="eventicon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${activityIcon(action)}"/></svg></span>`;

function viewActivity(entry) {
  if (!entry || (entry.action === 'import' && me().role !== 'Admin')) return;
  const date = new Date(entry.at);
  const changes = activityChanges(entry, model.boards, model.permissions);
  const created = ['import', 'create'].includes(entry.action);
  const fields = [
    ['By', userById(entry.actor)?.name || entry.name], ['Action', eventAction(entry.detail.text)],
    ['Date', activityDate(date)], ['Time', eventTime(date)],
    ['Activity Type', activityType(entry, model.boards)], ['Theme', entry.detail.theme],
  ];
  showDialog({ type: 'activity' }, `<h2 id="detail-title" class="activity-title">${eventIcon(entry.action)} Activity Details</h2>
    <dl class="activity-meta">${fields.filter(([, value]) => value).map(([label, value]) => `<div><dt>${label}</dt><dd>${text(value)}</dd></div>`).join('')}</dl>
    <h3>${created ? 'New theme summary' : 'Changes'}</h3>
    ${changes.length ? `<table class="activity-values"><thead><tr><th scope="col">Field</th>${created ? '' : '<th scope="col">Previous</th>'}<th scope="col">${created ? 'New value' : 'New'}</th></tr></thead>
      <tbody>${changes.map(({ label, previous, next }) => `<tr><th scope="row">${text(label)}</th>${created ? '' : `<td>${text(previous || '—')}</td>`}<td>${text(next || '—')}</td></tr>`).join('')}</tbody></table>` :
      `<p class="muted">${entry.detail.before === 'Owner only' ? 'Only the owner can view these values.' : 'No additional values were recorded for this action.'}</p>`}`);
}

function renderAdmin() {
  const coordinating = has('assign') || has('deadline');
  const rows = coordinating ? model.rows.filter((row) => row.period === model.period) : [];
  const coordination = coordinating ? `<h3>Administrative coordination · ${text(periodName(model.period))}</h3><p>
    ${rows.filter((row) => row.status === 'Rejected').length} rejected · ${model.cancellations.reduce((sum, item) => sum + item.total, 0)} cancellations ·
    ${rows.filter((row) => !['Approved', 'Completed'].includes(row.status) && row.deadline && row.deadline < isoToday()).length} overdue</p>` : '';
  $('content').innerHTML = `<section class="panel"><h2>Administration</h2><div class="toolbar">
    ${adminActions((has('create') ? button('+ Add theme', 'create', 'class="primary"') : '') + (has('import') ? button('Import assignments', 'import') : '') +
      (has('manageUsers') ? button('Users &amp; Permissions', 'manage-users') : '') + (me().owner ? button('System settings', 'settings') : ''))}
    ${button('All Themes', 'all-themes')}</div><p>Open an assignment to use the administrative controls granted to your account.</p>
    <p class="muted">${text(me().permissions.map((permission) => model.permissions[permission]).join(' · ') || 'No administrative actions have been granted.')}</p>${coordination}</section>`;
}
async function openAnnouncementNotification(noteId) {
  const note = model.notes.find(item => item.id === noteId);

  if (!note ||
      note.publication?.type !== 'announcement') return;

  const announcementId = note.publication.announcementId;

  if (!note.seen) {
    await perform({
      action: 'markRead',
      id: noteId
    });
  }

  $('notice').hidden = true;
  document.querySelector('[data-action=notice]').setAttribute('aria-expanded', 'false');

  if (detail.open) detail.close();

  go('Dashboard');

  requestAnimationFrame(() => {
    const item = document.getElementById(
      'announcement-' + announcementId
    );

    if (item) {
      item.scrollIntoView({
        behavior: 'smooth',
        block: 'center'
      });

      item.classList.add('announcement-highlight');

      setTimeout(() => {
        item.classList.remove('announcement-highlight');
      }, 3000);
    }
  });
}
function drawNotifications() {
  if (!model) return;
  $('unread').textContent = model.unread;
  const trigger = document.querySelector('[data-action=notice]');
  trigger.setAttribute('aria-label', `Notifications, ${model.unread} unread`);
  if ($('notice').hidden) return;
  $('notice').innerHTML = `<h2>Your notifications</h2>${model.unread ? button('Mark all as read', 'mark-all') : ''}
    ${model.notes.map((note) => { const row = rowById(note.assignment); return `<article${note.seen ? ' style="opacity:.65"' : ''}>
      ${note.publication ? `<b><a href="${text(note.publication.type === 'announcement'   ? '#announcement-' + note.publication.announcementId   : publicationUrl(note.publication))}" data-action="note-publication" data-id="${text(note.id)}">${text(note.publication.title)}</a></b><p>${text(note.message)}</p>` : `<b>${text(note.message)}</b>`}
      <p class="muted">${text(new Date(note.at).toLocaleString())}</p>
      ${row && !note.publication ? button('View assignment', 'note-view', `data-id="${text(row.id)}" data-value="${text(note.id)}"`) + formLink(row) : ''}
      ${!note.seen ? button('Mark as read', 'mark-read', `data-id="${text(note.id)}"`) : ''}</article>`; }).join('') || '<p>No notifications.</p>'}`;
}

function showDialog(view, html) {
  modal = view;
  detail.classList.toggle('activity-dialog', view.type === 'activity');
  $('detail-status').hidden = true;
  detailBody.innerHTML = html;
  if (view.type === 'activity') detail.scrollTop = 0;
  if (!detail.open) detail.showModal();
}

function reviewHistory(asset) {
  return asset.reviews.length ? `<div><h4>Reviewer history</h4>${asset.reviews.map((review) => `<div class="review-entry"><b title="Recorded as ${text(review.name)}">${text(userById(review.actor)?.name || review.name)}</b> · ${text(review.decision)}${review.requirement === 'second' ? ' · First approval (requested a second reviewer)' : review.stage === 'second' ? ' · Second review' : ''}${review.version !== asset.current?.id ? ' · Previous image' : ''}<br><span class="muted">${text(new Date(review.at).toLocaleString())}</span>${review.comment ? `<br>${text(review.comment)}` : ''}</div>`).join('')}</div>` : '';
}

function versionHistory(row, asset) {
  const versions = asset.versions.filter((version) => version.reviewStatus !== 'Draft' || version.userId === me().id);
  return versions.length ? `<div><h4>Image version history</h4>${versions.map((version, index) => button(`Previous ${index + 1}`, 'view-image',
    `data-id="${text(row.id)}" data-value="${text(version.id)}" title="${text(new Date(version.at).toLocaleString())}"`)).join('')}</div>` : '';
}

function uploadInput(row, asset, multiple = false) {
  return `<label>${asset ? 'Replace image' : multiple ? 'Select images' : 'Select image'}<input type="file" accept="image/png,image/jpeg,image/webp" data-upload="${text(row.id)}" ${asset ? `data-asset="${text(asset.id)}"` : ''} ${multiple ? 'multiple' : ''}></label>`;
}

function assetCard(row, asset, editable, review, title, dtod) {
  const image = asset.current;
  const attrs = `data-id="${text(row.id)}" data-asset="${text(asset.id)}" data-version="${text(image.id)}" data-status="${text(asset.status)}"`;
  const canComment = review && image.userId !== me().id && asset.status !== 'Draft';
  const first = asset.status === awaitingSecond ? asset.reviews.findLast((entry) => entry.version === image.id && entry.decision === 'Approved' && entry.requirement === 'second') : null;
  const canDecide = canComment && (asset.status === 'Submitted' || (first && first.actor !== me().id));
  const requirement = canDecide && asset.status === 'Submitted' ? `<label for="requirement-${text(asset.id)}">Approval Requirement</label>
    <select id="requirement-${text(asset.id)}"><option value="final">Final Approval</option><option value="second">Require Second Approval</option></select>
    <p class="muted">Final Approval: My approval is sufficient. No further review required.<br>Require Second Approval: My approval is recorded, but another reviewer must approve before finalisation.</p>` : '';
  return `<div class="asset"><b>${text(title)}</b><p>${pill(asset.status)}</p>${imageButton(row, image, dtod ? 'previewimg' : '', false)}
    <div class="asset-actions">${button('Full View', 'view-image', `data-id="${text(row.id)}" data-value="${text(image.id)}"`)}</div>
    ${editable && asset.status !== 'Approved' ? `${uploadInput(row, asset)}${button('Delete image', 'delete-image', `${attrs} class="danger"`)}` : ''}
    ${canComment ? `<label for="comment-${text(asset.id)}">Reviewer comment</label><textarea id="comment-${text(asset.id)}" maxlength="4000" placeholder="Required for revision or rejection"></textarea>${requirement}
      <div class="asset-actions">${button('Save comment', 'comment', attrs)}${canDecide ? `${button(first ? 'Give Final Approval' : 'Approve', 'review', `${attrs} data-value="Approved" class="green"`)}${button('Revise', 'review', `${attrs} data-value="Revision Required"`)}${button('Reject', 'review', `${attrs} data-value="Rejected" class="danger"`)}` : ''}</div>` : ''}
    ${reviewHistory(asset)}${versionHistory(row, asset)}</div>`;
}

function assignmentAssets(row, editable, review) {
  const images = active(row);
  const dtod = row.module === 'DTOD';
  if (!formats[row.module]) return '';
  const attrs = `data-id="${text(row.id)}"`;
  const bulkVersions = images.filter((image) => image.status === 'Submitted').map((image) => image.current.id);
  const upload = dtod ? (!images.length && editable ? uploadInput(row) : '') : editable ?
    `<div class="guidelines" data-drop="${text(row.id)}"><b>Upload images</b><p>Drag and drop or select multiple images. Images are grouped by exact dimensions.</p>${uploadInput(row, null, true)}</div>` : '';
  const sections = dtod ? (images.length ? assetCard(row, images[0], editable, review, 'DTOD Image · 1024 × 1024 px', true) : '<div class="empty-asset muted">No image uploaded · 1024 × 1024 px</div>') :
    formats[row.module].map(([format, width, height]) => {
      const matches = images.filter((image) => image.format === format);
      return `<h4>${format === 'Square Image' ? 'Square Images' : format} <small class="muted">${matches.length} images · ${width} × ${height} px</small></h4>
        ${matches.length ? `<div class="assetgrid">${matches.map((asset, index) => assetCard(row, asset, editable, review, `${format} ${index + 1}`, false)).join('')}</div>` : '<div class="empty-asset muted">No images uploaded</div>'}`;
    }).join('');
  const archived = row.assets.filter((asset) => !asset.current && (asset.reviews.length || asset.versions.some((version) => version.reviewStatus !== 'Draft' || version.userId === me().id)));
  return `<h3>${dtod ? 'Submitted image' : 'Submitted assets'}</h3>${upload}${sections}
    ${editable && images.some((asset) => asset.status === 'Draft') ? button(dtod ? 'Submit for Review' : 'Submit All for Review', 'submit', `${attrs} class="primary"`) : ''}
    ${review && !dtod && bulkVersions.length ? button('Approve All Pending', 'approve-all', `${attrs} data-versions="${text(bulkVersions.join(','))}" class="green"`) : ''}
    ${review && !dtod && images.some((asset) => asset.status === awaitingSecond) ? '<p class="muted">Images awaiting a second approval must be reviewed individually by a different reviewer.</p>' : ''}
    ${archived.length ? `<details><summary>Removed artwork and previous reviews</summary>${archived.map((asset) => `<h4>${text(asset.format)}</h4>${versionHistory(row, asset)}${reviewHistory(asset)}`).join('')}</details>` : ''}`;
}

function viewAssignment(id) {
  const row = rowById(id);
  if (!row) { if (detail.open) detail.close(); return; }
  const assigned = row.designerId === me().id;
  const design = me().role !== 'Viewer';
  const editable = design && assigned && !['Approved', 'Completed'].includes(row.status);
  const eligibleCancel = editable && ['In Progress', 'Revision Required'].includes(row.status) && !active(row).some((asset) => ['Approved', 'Submitted', awaitingSecond].includes(asset.status));
  const review = row.status !== 'Completed' && !assigned && (me().role === 'Reviewer' || has('review'));

  const attrs = `data-id="${text(id)}"`;
  const fields = [['Week', row.week], ['Reporting Month', months[Number(row.period.slice(5)) - 1]], ['Reporting Year', row.period.slice(0, 4)],
    ['Deadline', row.deadline], ['Designer / Storyteller', row.designerName], ['Date Assigned', row.assigned]];
  showDialog({ type: 'row', id }, `<div class="muted">${text(row.module)}</div>
    <h2 class="itemtitle" id="detail-title">${text(row.theme)} ${pill(row.status)}</h2>
    <div class="meta">${fields.map(([key, value]) => `<div><b>${key}</b><br>${text(value || '—')}</div>`).join('')}</div>
    ${row.designerName && !row.designerId ? `<p class="muted">Previous assignment status: ${text(row.legacyStatus || 'Assigned')}. An administrator can link the original assignee to their Discord account.</p>` : ''}
    <div class="brief"><b>Theme Description</b><br>${text(row.description || '—')}</div><div class="guidelines"><b>Guidelines / Notes</b><br>${text(row.guidelines || '—')}</div>
    <div class="assignment-actions">
      ${design && row.status === 'Available' && !row.designerName ? button('Claim assignment', 'claim', `${attrs} class="primary"`) : ''}
      ${eligibleCancel ? button('Cancel assignment', 'cancel', `${attrs} class="danger"`) : ''}${formLink(row)}
      
      ${adminActions(row.status === 'Completed'
        ? (me().role === 'Admin' ? button('Reopen Assignment', 'reopen-assignment', attrs) : '')
        : ((has('edit') || has('deadline') ? button('Edit theme', 'edit-theme', attrs) : '') +
           (has('assign') ? button('Assign / Reassign', 'assign-designer', attrs) : '') +
           (has('delete') ? button('Delete theme', 'delete-theme', `${attrs} class="danger"`) : '') +
           (me().role === 'Admin' && (row.designerId || row.designerName)
             ? button('Mark as Completed', 'complete-assignment', attrs)
             : '')))}

    </div>${assignmentAssets(row, editable, review)}`);
}

function inputField(label, name, value = '', type = 'text', extra = '') {
  return `<label>${label}<input name="${name}" type="${type}" value="${text(value)}" ${extra}></label>`;
}
function textarea(label, name, value = '') { return `<label>${label}<textarea name="${name}" maxlength="6000">${text(value)}</textarea></label>`; }
function boardSelect(selectedBoard) { return `<label>Activity<select name="board">${model.boards.filter((board) => ['dtod', 'shopping', selectedBoard].includes(board.id)).map((board) => option(board.id, board.name, selectedBoard)).join('')}</select></label>`; }

function themeEditor(row) {
  if (row && !has('edit') && !has('deadline') || !row && !has('create')) return;
  const title = row ? `Edit ${row.theme}` : 'Add theme';
  showDialog({ type: 'form' }, `<h2 id="detail-title">${text(title)}</h2><form class="form-grid" data-form="theme" data-id="${text(row?.id || '')}">
    ${!row || has('edit') && !active(row).length ? boardSelect(row?.board || (page === 'Shopping Guide' ? 'shopping' : 'dtod')) : ''}
    ${!row || has('edit') ? `${inputField('Theme Name', 'theme', row?.theme, 'text', 'required maxlength="200"')}
    ${inputField('Week', 'week', row?.week || 1, 'number', 'required min="1" max="60"')}
    ${inputField('Reporting month', 'period', row?.period || model.period, 'month', 'required')}
    ${textarea('Theme Description', 'description', row?.description)}${textarea('Guidelines / Notes', 'guidelines', row?.guidelines)}` : ''}
    ${has('deadline') ? inputField('Deadline', 'deadline', row?.deadline, 'date') : ''}
    <div><button class="primary">${row ? 'Save changes' : 'Create theme'}</button>${row ? button('Back to assignment', 'view', `data-id="${text(row.id)}"`) : ''}</div></form>`);
}

function assignmentEditor(row) {
  if (!row || !has('assign')) return;
  showDialog({ type: 'form' }, `<h2 id="detail-title">Assign / Reassign</h2><p>${text(row.theme)}</p><p>Reassignment archives existing artwork and starts a new submission for the selected designer.</p>
    <form class="form-grid" data-form="assign" data-id="${text(row.id)}"><label>Designer / Storyteller<select name="designerId">
    ${option('', 'Unassigned', row.designerId)}${model.users.filter((user) => user.role !== 'Viewer').sort((left, right) => left.name.localeCompare(right.name)).map((user) => option(user.id, `${user.name} · ${user.role}`, row.designerId)).join('')}</select></label>
    <div><button class="primary">Save assignment</button>${button('Back to assignment', 'view', `data-id="${text(row.id)}"`)}</div></form>`);
}

function importer() {
  if (!has('import')) return;
  importPreview = undefined;
  showDialog({ type: 'import' }, `<h2 id="detail-title">Import assignments</h2><form class="form-grid" data-form="import-preview">
    ${boardSelect(page === 'Shopping Guide' ? 'shopping' : 'dtod')}${inputField('Reporting month', 'period', model.period, 'month', 'required')}
    <label>Discord announcement<textarea name="announcement" rows="8" maxlength="75000" required placeholder="🎁 Week 4 | Deadline: December 14&#10;Theme: Winter Couture&#10;Description: …&#10;Design Guidelines: …"></textarea></label>
    <div><button class="primary">Preview import</button></div></form><div id="import-preview"></div>`);
}

function previewAnnouncement(fields) {
  const { rows, errors } = parseAnnouncement(fields.announcement, fields.period, fields.board);
  importPreview = errors.length ? undefined : rows.map((row) => has('deadline') ? row : { ...row, deadline: '', parsedDeadline: row.deadline });
  $('import-preview').innerHTML = `<h3>Import preview</h3>${!has('deadline') ? '<p>Deadlines cannot be published by this account.</p>' : ''}
    ${errors.length ? `<ul>${errors.map((error) => `<li>${text(error)}</li>`).join('')}</ul>` : ''}
    ${rows.map((row) => `<section class="brief"><b>${text(row.theme)}</b> · ${text(periodName(row.period))}<br>Week: ${text(row.week || 'Missing')} · Deadline: ${text(row.deadline || 'Missing')}<br>Description: ${text(row.description || '—')}${row.guidelines ? '<br>Design guidelines: ' + text(row.guidelines) : ''}</section>`).join('')}
    ${importPreview ? button(`Publish ${rows.length} ${rows.length === 1 ? 'theme' : 'themes'}`, 'publish', 'class="primary"') : ''}`;
}

async function manageUsers() {
  if (!has('manageUsers')) return;
  const people = await api('?users=1');
  showDialog({ type: 'users' }, `<h2 id="detail-title">Users &amp; Permissions</h2><p>Manage application roles for eligible Discord members. Only the protected owner can appoint Admins or change their permissions.</p>
    ${people.sort((left, right) => Number(right.owner) - Number(left.owner) || left.name.localeCompare(right.name)).map((user) => {
      const selectedRole = user.role === 'Admin' ? 'Admin' : user.applicationRole || '';
      const canAppoint = me().owner && user.member;
      const readOnly = user.owner ? 'The owner’s administrative access is protected.' : user.id === me().id ?
        'You cannot change your own role or permissions.' : user.role === 'Admin' && !me().owner ? 'Only the owner can manage this Admin.' : '';
      return `<div class="role-person"><p class="identity">${avatar(user)}<b>${text(user.name)}</b> · ${text(user.role || 'No app access')}</p>
        <p class="muted">Discord: @${text(user.discordUsername)} · ID ${text(user.id)}</p>
        ${readOnly ? `<p class="muted">${readOnly}</p>` : `<form class="form-grid" data-form="permissions" data-id="${text(user.id)}">
          ${!user.member ? '<p class="muted">This former member’s Admin access can be removed.</p>' : ''}
          <label>Application role<select name="role" data-application-role>
            ${option('', `Discord default (${user.discordDefaultRole || 'No app access'})`, selectedRole)}
            ${user.discordDefaultRole ? ['Designer', 'Reviewer', 'Viewer'].map((role) => option(role, role, selectedRole)).join('') : ''}
            ${canAppoint ? option('Admin', 'Admin', selectedRole) : ''}</select></label>
          ${canAppoint ? `<fieldset data-admin-permissions ${selectedRole === 'Admin' ? '' : 'hidden'}><legend>Administrative permissions</legend>${Object.entries(model.permissions).map(([id, name]) => `<label class="inline-check"><input type="checkbox" name="permission" value="${text(id)}" ${user.permissions.includes(id) ? 'checked' : ''}> ${text(name)}</label>`).join('')}</fieldset>` : ''}
          <div><button class="primary">Save role and permissions</button></div></form>`}</div>`;
    }).join('')}`);
}

function settingsDialog() {
  if (!me().owner) return;
  showDialog({ type: 'form' }, `<h2 id="detail-title">System settings</h2><form class="form-grid" data-form="settings">
    ${inputField('Shopping Guide official form URL', 'form', model.form, 'url', 'maxlength="2000" placeholder="https://…"')}
    <p class="muted">Leave blank to hide the Shopping Guide submission link. This does not affect the DTOD form.</p><div><button class="primary">Save settings</button></div></form>`);
}

function profile() {
  const choices = { newThemes: 'New available themes', review: 'Review decisions and comments', deadlines: 'Deadline reminders', assignments: 'Assignment updates' };
  const pushAvailable = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  showDialog({ type: 'profile' }, `<h2 id="detail-title">My Profile</h2><p class="identity">${avatar(me())} <b>${text(me().name)}</b></p>
    <p>Application role: <b>${text(me().role)}</b></p><p class="muted">Discord: @${text(me().discordUsername)} · ID ${text(me().id)}</p>
    <p>${button('Edit Profile', 'edit-profile')} ${button('My Contributions', 'my-contributions')}</p>
    <h3>Notification preferences</h3><p>Assignment and review updates remain available in-app. Choose reminder and browser push preferences below.</p>
    ${Object.entries(choices).map(([key, label]) => `<label class="inline-check"><input type="checkbox" data-preference="${key}" ${me().preferences[key] !== false ? 'checked' : ''}> ${label}</label>`).join('')}
    <p>${pushAvailable ? `${button('Enable browser push on this device', 'push-enable')} ${button('Disable browser push on this device', 'push-disable')}` : 'Browser push is not supported on this device.'}</p>
    <form data-form="logout" action="/api/logout" method="post"><button>Log out</button></form>`);
}

function editProfile() {
  showDialog({ type: 'edit-profile' }, `<h2 id="detail-title">Edit Profile</h2><form class="form-grid" data-form="profile">
    <label>Preferred display name<input name="displayName" value="${text(me().preferredName)}" placeholder="${text(me().discordDisplayName)}" maxlength="80" autocomplete="nickname" aria-describedby="display-name-help"></label>
    <p class="muted" id="display-name-help">Leave blank to use your Discord display name. Your Discord account and application role stay the same.</p>
    <div><button class="primary">Save display name</button> ${button('Back to My Profile', 'profile')}</div></form>`);
}

function myContributions() {
  const { totals } = contributions(model.rows, model.period, me().id);
  showDialog({ type: 'contributions' }, `<h2 id="detail-title">My Contributions</h2><p class="muted">Your creative progress · ${text(periodName(model.period))}</p>
    <div class="cards contribution-cards">${contributionColumns.map(([key, label]) => `<div class="card" style="--c:#20375c">${label}<b>${totals[key]}</b></div>`).join('')}</div>
    ${button('Back to My Profile', 'profile')}`);
}

async function browserPush(enabled) {
  if (enabled && await Notification.requestPermission() !== 'granted') throw new Error('Browser notification permission was not granted.');
  const registration = await navigator.serviceWorker.register('/design/push-worker.js', { scope: '/design/' });
  await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (enabled && !subscription) {
    const { key } = await api('?push=1');
    const bytes = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (character) => character.charCodeAt(0));
    subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
  }
  if (subscription) {
    await api('', { action: 'pushSubscription', subscription: subscription.toJSON(), remove: !enabled });
    if (!enabled) await subscription.unsubscribe();
  }
  if (enabled) await api('', { action: 'preferences', browserPush: true });
  const status = $('detail-status');
  status.dataset.error = 'false';
  status.textContent = enabled ? 'Browser push is enabled on this device.' : 'Browser push is disabled on this device.';
  status.hidden = false;
}

function openImage(row, id) {
  if (!row) return;
  const image = row.assets.flatMap((asset) => [asset.current, ...asset.versions]).find((item) => item?.id === id);
  if (!image) return;
  $('view-title').textContent = row.theme;
  $('original').href = mediaUrl(row.id, id, true);
  $('original').download = image.name;
  $('dimensions').textContent = `${image.width} × ${image.height} px`;
  if (!viewer.open) viewer.showModal();
  fullImage.alt = `${row.theme} artwork`;
  fullImage.onload = fitImage;
  fullImage.onerror = () => { $('dimensions').textContent = 'Image unavailable. Reopen it to retry.'; };
  fullImage.src = mediaUrl(row.id, id);
  if (fullImage.complete && fullImage.naturalWidth) fitImage();
}

function setZoom(value) {
  if (!fullImage.naturalWidth) return;
  zoom = Math.max(0.05, Math.min(8, value));
  fullImage.style.width = fullImage.naturalWidth * zoom + 'px';
  $('zoom-label').textContent = Math.round(zoom * 100) + '%';
}

function fitImage() {
  setZoom(Math.min(1, (stage.clientWidth - 8) / fullImage.naturalWidth, (stage.clientHeight - 8) / fullImage.naturalHeight));
  stage.scrollTo(0, 0);
}

stage.addEventListener('pointerdown', (event) => {
  if (event.target !== fullImage) return;
  drag = [event.clientX, event.clientY, stage.scrollLeft, stage.scrollTop];
  stage.setPointerCapture(event.pointerId);
  event.preventDefault();
});
stage.addEventListener('pointermove', (event) => {
  if (drag) stage.scrollTo(drag[2] + drag[0] - event.clientX, drag[3] + drag[1] - event.clientY);
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(name, () => { drag = undefined; });
viewer.addEventListener('keydown', (event) => {
  if (event.key === '+' || event.key === '=') setZoom(zoom * 1.25);
  if (event.key === '-') setZoom(zoom * 0.8);
});

function exportCsv() {
  const cells = page === 'Activity Log' ? [['Actor', 'Timestamp', 'Action', 'Theme', 'Previous values', 'New values'], ...events.map((entry) =>
    [entry.name, entry.at, entry.detail.text, entry.detail.theme, JSON.stringify(entry.detail.before), JSON.stringify(entry.detail.after)])] :
    [[...columns.map(([label]) => label), 'Activity', 'Reporting Month'], ...tableRows.map((row) => [...columns.map(([, key]) => key === 'comment' ? rowComment(row) : key === 'photo' ? firstAsset(row)?.name : row[key]), row.module, row.period])];
  const csv = cells.map((line) => line.map((value) => {
    const cell = String(value ?? '');
    return `"${(/^[\u0000-\u0020]*[=+@-]/.test(cell) ? "'" + cell : cell).replaceAll('"', '""')}"`;
  }).join(',')).join('\r\n');
  const link = document.createElement('a');
  link.download = `${page.toLowerCase().replaceAll(' ', '-')}.csv`;
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

async function perform(input, next) {
  const response = await api('', input);
  await refresh();
  if (next) await next(response);
  if (page === 'Activity Log') await loadActivity();
}

function publishThemes(input, next) {
  const signature = JSON.stringify(input);
  if (signature !== publicationRequest?.signature) publicationRequest = { signature, requestId: crypto.randomUUID() };
  return perform({ ...input, requestId: publicationRequest.requestId }, async (result) => {
    await next(result);
    publicationRequest = undefined;
  });
}

async function singleUpload(row, file, asset) {
  const chunk = 3 * 1024 * 1024;
  const parts = Math.ceil(file.size / chunk);
  if (parts === 0 || parts > 5) throw new Error('Choose an image no larger than 15 MiB. Original files are not compressed.');
  const { upload } = await api('', { action: 'startUpload', id: row.id });
  try {
    for (let index = 0; index < parts; index++) await api(`?upload=${encodeURIComponent(upload)}&part=${index}`, file.slice(index * chunk, (index + 1) * chunk), true);
    await api('', { action: 'finishUpload', upload, parts, name: file.name, asset: asset?.id, expected: asset?.current.id });
  } catch (error) {
    await api('', { action: 'cancelUpload', upload }).catch(() => {});
    throw error;
  }
}

async function uploadFiles(id, files, assetId) {
  const row = rowById(id);
  if (!row || !files.length) return;
  const asset = row.assets.find((item) => item.id === assetId);
  if (asset && !window.confirm('Replace this image? The original remains in its version history.')) return;
  const work = row.module === 'DTOD' || asset ? [files[0]] : files;
  const errors = [];
  for (const [index, file] of work.entries()) {
    $('detail-status').textContent = `Uploading ${index + 1} of ${work.length}: ${file.name}`;
    $('detail-status').hidden = false;
    try { await singleUpload(row, file, asset); }
    catch (error) {
      if (error.status === 401) throw error;
      errors.push(`${file.name}: ${error.message}`);
    }
  }
  await refresh();
  if (detail.open && modal?.id === id) viewAssignment(id);
  if (errors.length) throw new Error(errors.join('\n'));
}

document.addEventListener('input', (event) => {
  if (!model) return;
  if (event.target.id === 'table-search') { search = event.target.value; renderTable(); }
  if (event.target.closest('[data-form=import-preview]') && importPreview) {
    importPreview = undefined;
    $('import-preview').innerHTML = '<p>Preview again to publish your changes.</p>';
  }
});

async function run(work, target) {
  if (busy || !model) return;
  busy = true;
  if (target) target.disabled = true;
  $('detail-status').hidden = true;
  $('detail-status').dataset.error = 'false';
  try { await work(); } catch (error) { report(error); }
  finally { busy = false; if (target) target.disabled = false; }
}

document.addEventListener('change', (event) => {
  if (!model) return;
  const target = event.target;
  if (['year', 'month', 'activity', 'photo-user'].includes(target.id)) return render();
  if (target.id === 'table-status') { statusFilter = target.value; return renderTable(); }
  if (target.id === 'mobile-sort') {
    const [key, direction] = target.value.split(':');
    if (sortableColumns.some(([, column]) => column === key)) { sort = key; ascending = direction === 'asc'; renderTable(); }
    return;
  }
  if (Object.hasOwn(target.dataset, 'applicationRole')) {
    const fieldset = target.form.querySelector('[data-admin-permissions]');
    if (fieldset) fieldset.hidden = target.value !== 'Admin';
    return;
  }
  if (target.dataset.upload) {
    const files = [...target.files]; target.value = '';
    return run(() => uploadFiles(target.dataset.upload, files, target.dataset.asset), target);
  }
  if (target.dataset.preference) return run(async () => {
    try { await perform({ action: 'preferences', [target.dataset.preference]: target.checked }); }
    catch (error) { target.checked = !target.checked; throw error; }
  }, target);
});

document.addEventListener('dragover', (event) => { if (event.target.closest('[data-drop]')) event.preventDefault(); });
document.addEventListener('drop', (event) => {
  const surface = event.target.closest('[data-drop]');
  if (!surface) return;
  event.preventDefault();
  run(() => uploadFiles(surface.dataset.drop, [...event.dataTransfer.files]));
});

document.addEventListener('submit', (event) => {
  const form = event.target;
  if (!form.matches('[data-form]') || form.dataset.form === 'logout') return;
  event.preventDefault();
  if (!model) return;
  const input = new FormData(form), fields = Object.fromEntries(input), id = form.dataset.id;
  if (form.dataset.form === 'import-preview') return previewAnnouncement(fields);
  run(async () => {
    switch (form.dataset.form) {
      case 'announcement':
      return perform({
        action: fields.id
          ? 'editAnnouncement'
          : 'createAnnouncement',
        id: fields.id,
        title: fields.title,
        category: fields.category,
        content: fields.content,
        pinned: input.has('pinned')
      }, () => {
        detail.close();
        renderDashboard();
      });
      case 'theme': return id ? perform({ ...fields, action: 'edit', id }, () => viewAssignment(id)) :
        publishThemes({ ...fields, action: 'create' }, (response) => viewAssignment(response.id));
      case 'assign': return perform({ action: 'assign', designerId: fields.designerId, id }, () => viewAssignment(id));
      case 'permissions': return perform({ action: 'permissions', id, role: fields.role || null,
        permissions: fields.role === 'Admin' ? input.getAll('permission') : [] }, manageUsers);
      case 'profile': return perform({ action: 'profile', displayName: fields.displayName }, profile);
      case 'settings': return perform({ action: 'settings', form: fields.form }, () => detail.close());
      default: return undefined;
    }
  }, event.submitter);
});

document.addEventListener('click', (event) => {
  const target = event.target.closest('[data-action]');
  if (!target || !model) return;
  const { action, id, value, asset: assetId } = target.dataset;
  const row = id ? rowById(id) : undefined;
  const asset = row?.assets.find((item) => item.id === assetId);
  const reopen = () => { if (detail.open) viewAssignment(id); };
  switch (action) {
    case 'nav': return go(value);
    case 'all-themes': return go('All Themes');
    case 'announcement-create': return announcementEditor();
    case 'announcement-edit': return announcementEditor(id);
    case 'announcement-pin': return run(() => perform({ action: 'pinAnnouncement', id }), target);
    case 'announcement-archive': return window.confirm('Archive or restore this announcement?') && run(() => perform({ action: 'archiveAnnouncement', id }), target);
    case 'announcement-delete': return window.confirm('Permanently delete this announcement?') && run(() => perform({ action: 'deleteAnnouncement', id }), target);
    case 'dashboard-filter': go('All Themes', defaults()); statusFilter = value; return render();
    case 'sort': if (sort === value) ascending = !ascending; else { sort = value; ascending = true; } return renderTable();
    case 'complete-assignment': {
      if (!row || me().role !== 'Admin') return;
    
      const reason = window.prompt(
        'Enter the completion remarks:',
        'Assignment completed and published.'
      );
    
      if (!reason?.trim()) return;
    
      return run(() => perform({
        action: 'complete',
        id,
        reason: reason.trim()
      }, reopen), target);
    }
    
    case 'reopen-assignment':
      return row && me().role === 'Admin' &&
        window.confirm('Reopen this completed assignment?') &&
        run(() => perform({
          action: 'reopen',
          id
        }, reopen), target);

      
    case 'view': return viewAssignment(id);
    case 'activity-details': return viewActivity(events[Number(value)]);
    case 'view-image': return openImage(row, value);
    case 'close-detail': return detail.close();
    case 'close-viewer': return viewer.close();
    case 'fit': return fitImage();
    case 'zoom-in': return setZoom(zoom * 1.25);
    case 'zoom-out': return setZoom(zoom * 0.8);
    case 'actual-size': return setZoom(1);
    case 'notice': $('notice').hidden = !$('notice').hidden; target.setAttribute('aria-expanded', String(!$('notice').hidden)); return drawNotifications();
    case 'print': return window.print();
    case 'csv': return exportCsv();
    case 'profile': return profile();
    case 'edit-profile': return editProfile();
    case 'my-contributions': return myContributions();
    case 'create': return themeEditor();
    case 'edit-theme': return row && themeEditor(row);
    case 'assign-designer': return assignmentEditor(row);
    case 'settings': return settingsDialog();
    case 'import': return importer();
    case 'more-activity': return run(() => loadActivity(true), target);
    case 'manage-users': return run(manageUsers, target);
    case 'push-enable': return run(() => browserPush(true), target);
    case 'push-disable': return run(() => browserPush(false), target);
    case 'mark-all': return run(() => perform({ action: 'markAll' }), target);
    case 'mark-read': return run(() => perform({ action: 'markRead', id }), target);
    case 'note-view':
      $('notice').hidden = true; document.querySelector('[data-action=notice]').setAttribute('aria-expanded', 'false');
      viewAssignment(id); return run(() => perform({ action: 'markRead', id: value }), target);
    case 'note-publication': {
      if (model.notes.find(note => note.id === id)
          ?.publication?.type === 'announcement') {
        event.preventDefault();
        return run(
          () => openAnnouncementNotification(id),
          target
        );
      }
      const note = model.notes.find((item) => item.id === id);
      if (!note?.publication || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !openPublication(note.publication)) return;
      event.preventDefault();
      $('notice').hidden = true; document.querySelector('[data-action=notice]').setAttribute('aria-expanded', 'false');
      if (!note.seen) return run(() => perform({ action: 'markRead', id }), target);
      return;
    }
    case 'publish': return importPreview && run(() => publishThemes({ action: 'import', rows: importPreview }, () => detail.close()), target);
    case 'claim':
    case 'submit': return run(() => perform({ action, id }, reopen), target);
    case 'cancel': return window.confirm('Cancel this assignment and release it to other designers?') && run(() => perform({ action, id }, reopen), target);
    case 'delete-theme': return window.confirm('Delete this theme? Its audit trail and artwork history are preserved.') && run(() => perform({ action: 'delete', id }, () => detail.close()), target);
    case 'delete-image': return asset && window.confirm('Delete this image from the submission? Its version history is preserved.') &&
      run(() => perform({ action: 'deleteImage', id, asset: assetId, expected: asset.current.id }, reopen), target);
    case 'review':
    case 'comment': return asset && run(() => perform({ action, id, asset: assetId, expected: target.dataset.version, expectedStatus: target.dataset.status, decision: value,
      requirement: value === 'Approved' ? $(`requirement-${assetId}`)?.value : undefined, comment: $(`comment-${assetId}`).value }, reopen), target);
    case 'approve-all': return row && window.confirm('Approve all images awaiting a first review? Images awaiting a second approval are not included.') &&
      run(() => perform({ action: 'approveAll', id, images: target.dataset.versions.split(',') }, reopen), target);
    default: return undefined;
  }
});

detail.addEventListener('click', (event) => {
  if (modal?.type !== 'activity' || event.target !== detail) return;
  const bounds = detail.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) detail.close();
});
detail.addEventListener('close', () => {
  if (detail.open) return;
  if (modal?.type === 'activity') detailBody.replaceChildren();
  modal = null;
  importPreview = undefined;
});
$('signin-link').addEventListener('click', () => {
  const target = publicationTarget(window.location.search);
  if (target) {
    try { window.sessionStorage.setItem(publicationReturnKey, new URLSearchParams(target).toString()); } catch {}
  }
});
// Refresh only when someone taps or returns to the tab (at most once a minute),
// so an idle open Hub lets the database sleep.
let polls = 0;
let lastPoll = Date.now();
const poll = () => {
  if (!model || busy || document.visibilityState !== 'visible') return;
  if (Date.now() - lastPoll < 60_000) return;
  lastPoll = Date.now();
  polls++;
  refresh({ reminders: polls % 5 === 0 }).catch(report);
};
refresh({ reminders: true }).catch((error) => (isDenied(error) ? showDenied() : showWelcome(error.status === 401 ? 'Sign in with your authorised Discord account.' : error.message)));
document.addEventListener('visibilitychange', poll);
document.addEventListener('pointerdown', poll, { passive: true });
document.addEventListener('keydown', poll);
