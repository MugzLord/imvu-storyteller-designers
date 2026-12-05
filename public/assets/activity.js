const dateParts = { day: '2-digit', month: 'short', year: 'numeric' };
const localDate = new Intl.DateTimeFormat('en-GB', dateParts);
const auditDate = new Intl.DateTimeFormat('en-GB', { ...dateParts, timeZone: 'UTC' });
const auditMonth = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const activityDate = (date, formatter = localDate) => formatter.formatToParts(date).map(({ type, value }) => type === 'month' ? value.slice(0, 3) : value).join('');
const dateValue = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) ? activityDate(new Date(value), auditDate) : '';
const monthValue = (value) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? auditMonth.format(new Date(`${value}-01`)) : '';
const words = (value) => typeof value === 'string' ? value.trim() : '';

const fields = [
  ['theme', 'Theme'], ['period', 'Reporting month', monthValue], ['week', 'Week', (value) => /^[1-9]\d*$/.test(value) ? String(value) : ''],
  ['deadline', 'Deadline', dateValue], ['description', 'Description'], ['guidelines', 'Design guidelines'],
  ['designerName', 'Designer / Storyteller'], ['assigned', 'Date assigned', dateValue], ['status', 'Assignment status'],
  
  ['approvedAt', 'Final approval date', (value) => dateValue(String(value || '').slice(0, 10))],
  ['completedAt', 'Completion date', (value) => dateValue(String(value || '').slice(0, 10))],
  ['completionReason', 'Completion remarks'],
  ['completedBy', 'Completion method', (value) => value ? (value === 'system' ? 'Automatic completion' : 'Manual completion by administrator') : ''],

];

const icons = {
  publish: 'M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5',
  theme: 'M4 4h16v16H4zM8 9h8m-8 5h6',
  assignment: 'M12 3v12m-4-4 4 4 4-4M5 20h14',
  artwork: 'M3 4h18v16H3zM3 17l5-5 4 4 3-3 6 6M15 8h2',
  review: 'M4 4h16v13h-9l-5 4v-4H4zM8 10l2 2 5-5',
  account: 'M4 20v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  settings: 'M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-6 0v6',
  complete: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM7 12l3 3 7-7',
  reopen: 'M3 12a9 9 0 1 0 3-7M3 3v9h9',

};

export function activityIcon(action) {
  if (action === 'complete') return icons.complete;
  if (action === 'reopen') return icons.reopen;
  if (action === 'import' || action === 'create') return icons.publish;
  if (['claim', 'assign', 'cancel'].includes(action)) return icons.assignment;
  if (['upload', 'deleteImage', 'submit'].includes(action)) return icons.artwork;
  if (['review', 'comment', 'approveAll'].includes(action)) return icons.review;
  if (['profile', 'permissions'].includes(action)) return icons.account;
  return action === 'settings' ? icons.settings : icons.theme;
}

export function activityType(entry, boards) {
  const { before, after, board } = entry.detail;
  const record = after || before;
  return words(record?.module) || boards.find((item) => item.id === (record?.board || board))?.name ||
    (entry.action === 'profile' ? 'Profile' : ['permissions', 'settings'].includes(entry.action) ? 'Administration' : 'Theme activity');
}

function artworkChanges(before, after, add) {
  const previous = new Map((before?.assets || []).map((asset) => [asset.id, asset]));
  const next = new Map((after?.assets || []).map((asset) => [asset.id, asset]));
  for (const id of new Set([...previous.keys(), ...next.keys()])) {
    const oldAsset = previous.get(id), newAsset = next.get(id);
    const oldImage = oldAsset?.current, newImage = newAsset?.current;
    const name = words(newAsset?.format || oldAsset?.format) || 'Artwork';
    if (oldImage?.id !== newImage?.id) {
      const oldFile = oldImage ? words(oldImage.name) || 'Image attached' : '';
      const newFile = newImage ? words(newImage.name) || 'Image attached' : '';
      add(/\bimage$/i.test(name) ? name : `${name} image`, oldFile, newFile && newFile === oldFile ? `${newFile} (replacement)` : newFile);
    }
    if (oldImage && newImage) add(`${name} status`, words(oldAsset.status), words(newAsset.status));
    for (const review of (newAsset?.reviews || []).slice(oldAsset?.reviews?.length || 0)) {
      add(`${name} reviewer comment`, '', words(review.comment));
    }
  }
}

export function activityChanges(entry, boards, permissionLabels) {
  const { before, after } = entry.detail;
  const changes = [];
  const add = (label, previous, next) => {
    if (previous !== next) changes.push({ label, previous, next });
  };

  if (entry.action === 'settings') {
    if (before === 'Owner only') return changes;
    add('Shopping Guide official form', words(before?.form), words(after?.form));
  } else if (entry.action === 'profile') {
    add('Display name', words(before?.displayName), words(after?.displayName));
    if (Boolean(before?.preferredName) !== Boolean(after?.preferredName)) {
      add('Name source', before?.preferredName ? 'Preferred name' : 'Discord display name', after?.preferredName ? 'Preferred name' : 'Discord display name');
    }
  } else if (entry.action === 'permissions') {
    add('Application role', words(before?.role), words(after?.role));
    add('Role override', words(before?.applicationRole) || 'Discord default', words(after?.applicationRole) || 'Discord default');
    const permissions = (snapshot) => Array.isArray(snapshot?.permissions) ?
      snapshot.permissions.filter((key) => Object.hasOwn(permissionLabels, key)).map((key) => permissionLabels[key]).sort().join(', ') || 'None granted' : '';
    add('Admin permissions', permissions(before), permissions(after));
  } else {
    const boardName = (record) => words(record?.module) || boards.find((item) => item.id === record?.board)?.name || '';
    if (before && after) add('Activity type', boardName(before), boardName(after));
    for (const [key, label, format = words] of fields) add(label, format(before?.[key]), format(after?.[key]));
    artworkChanges(before, after, add);
  }
  return changes;
}
