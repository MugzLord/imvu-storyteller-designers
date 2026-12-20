import { cfg } from './env.js';
export const permissions = {
  create: 'Create themes', import: 'Bulk import themes', edit: 'Edit theme details', deadline: 'Manage deadlines',
  assign: 'Assign and reassign designers', delete: 'Delete themes', review: 'Review submissions', manageUsers: 'Manage user roles',
};

export const MEMBER_ROLES = ['Designer', 'Reviewer', 'Viewer'];
export const AWAITING_SECOND = 'Awaiting Second Approval';
export const STATUS = [
  'Available',
  'In Progress',
  'Submitted',
  AWAITING_SECOND,
  'Revision Required',
  'Partially Approved',
  'Approved',
  'Rejected',
  'Completed',
];

export const FORMATS = {
  DTOD: [['DTOD Image', 1024, 1024]],
  'Shopping Guide': [['Banner', 960, 250], ['Square Image', 1024, 1024], ['Instagram Story', 1080, 1920]],
};
export const DTOD_FORM = 'https://docs.google.com/forms/d/e/1FAIpQLSdytIxxVINaPiytLVbneNilsq8z3jnA5TYg0PxWkJwCPq4kPg/viewform';
export const DEFAULT_BOARDS = [{ id: 'dtod', name: 'DTOD' }, { id: 'shopping', name: 'Shopping Guide' }];
export const DATE_NOW = () => new Date().toISOString().slice(0, 10);
export const list = (value) => (value || '').split(',').map((item) => item.trim()).filter(Boolean);
export const isAllowlisted = (id) => typeof id === 'string' && /^\d+$/.test(id) && list(cfg('ALLOWED_DISCORD_USER_IDS')).includes(id);
export const isGuest = (id) => typeof id === 'string' && /^\d+$/.test(id) && list(cfg('GUEST_DISCORD_IDS')).includes(id);
export const ownerId = () => list(cfg('ADMIN_DISCORD_IDS'))[0];
export const clean = (value, length = 200) => typeof value === 'string' ? value.trim().slice(0, length) : '';
export const discordName = (user) => user.discordDisplayName || user.name;
export const displayName = (user) => user.preferredName ?? discordName(user);
export const validDate = (value) => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

export function access(user) {
  if (user && isGuest(user.id)) return { id: user.id, name: displayName(user), discordUsername: user.name, discordDisplayName: discordName(user),
    preferredName: user.preferredName ?? null, avatar: user.avatar, owner: false, role: 'Viewer', permissions: [], preferences: user.preferences || {}, guest: true };
  const allowlisted = isAllowlisted(user?.id);
  if (!user?.member && !allowlisted) return null;
  const owner = user.id === ownerId();
  const roles = list(cfg('DISCORD_ROLE_IDS'));
  const admin = Array.isArray(user.permissions);
  // Staff (Discord Staff role) review designs: they get into the Design Hub as Reviewers by default.
  const staffRole = list(cfg('VOLUNTEER_ROLE_IDS'))[ROLE_KEYS.staff];
  const staff = !!user.member && !!staffRole && Array.isArray(user.roles) && user.roles.includes(staffRole);
  const reviewer = staff || list(cfg('REVIEWER_DISCORD_IDS')).includes(user.id);
  const viewer = list(cfg('VIEWER_DISCORD_IDS')).includes(user.id);
  if (!allowlisted && !owner && !admin && !reviewer && !viewer && !roles.some((role) => user.roles.includes(role))) return null;
  const defaultRole = reviewer ? 'Reviewer' : viewer ? 'Viewer' : 'Designer';
  return {
    id: user.id, name: displayName(user), discordUsername: user.name, discordDisplayName: discordName(user),
    preferredName: user.preferredName ?? null, avatar: user.avatar, owner,
    role: owner || admin ? 'Admin' : MEMBER_ROLES.includes(user.applicationRole) ? user.applicationRole : defaultRole,
    permissions: owner ? Object.keys(permissions) : admin ? user.permissions : [],
    preferences: user.preferences || {},
  };
}

export const can = (user, permission) => user.role === 'Admin' && user.permissions.includes(permission);
export const discordDefaultRole = (user) => access({ ...user, permissions: null, applicationRole: null })?.role ?? null;

export function preferredNameValue(value) {
  requireCondition(typeof value === 'string' && value.isWellFormed(), 400, 'Enter a valid display name.');
  const name = value.trim();
  requireCondition(name.length <= 80, 400, 'Use 80 characters or fewer.');
  requireCondition(!/[\p{Cc}\p{Bidi_Control}]/u.test(value) && (!name || /[^\p{Cf}\p{Z}]/u.test(name)), 400, 'Enter a display name without invisible control characters.');
  return name || null;
}

export function userAccessChange(actor, target, input) {
  requireCondition(can(actor, 'manageUsers'), 403, 'You cannot manage user roles.');
  requireCondition(target, 404, 'The Discord member could not be found.');
  requireCondition(target.id !== ownerId() && target.id !== actor.id, 403, 'You cannot change your own access or the protected owner’s access.');
  const legacy = !Object.hasOwn(input, 'role');
  if (legacy) {
    requireCondition(actor.owner, 403, 'Only the owner can change administrator access.');
    requireCondition(typeof input.admin === 'boolean', 400, 'Select a valid application role.');
  } else requireCondition(input.role === null || input.role === 'Admin' || MEMBER_ROLES.includes(input.role), 400, 'Select a valid application role.');
  const admin = legacy ? input.admin : input.role === 'Admin';
  const delegated = Array.isArray(target.permissions);
  requireCondition(actor.owner || (!admin && !delegated), 403, 'Only the owner can change administrator access or permissions.');
  requireCondition(target.member || isAllowlisted(target.id) || (actor.owner && delegated && !admin && (legacy || input.role === null)), 403, 'This account is not a member of the required Discord server or on the allowlist.');
  if (admin) requireCondition(Array.isArray(input.permissions) && input.permissions.every((key) => typeof key === 'string' && Object.hasOwn(permissions, key)), 400, 'Invalid administrative permissions.');
  if (!admin && !legacy && (input.role !== null || !actor.owner)) {
    requireCondition(discordDefaultRole(target), 403, 'This account does not meet Discord access requirements.');
  }
  return { permissions: admin ? [...new Set(input.permissions)].sort() : null,
    applicationRole: legacy || admin ? target.applicationRole ?? null : input.role };
}


export const canReview = (user, row) =>
  row.status !== 'Completed' &&
  user.id !== row.designerId &&
  (user.role === 'Reviewer' || can(user, 'review'));

export const canUpload = (user, row) =>
  user.role !== 'Viewer' &&
  user.id === row.designerId &&
  !['Approved', 'Completed'].includes(row.status);

export const canCancel = (user, row) => canUpload(user, row) &&
  ['In Progress', 'Revision Required'].includes(row.status) && !activeAssets(row).some((image) => ['Approved', 'Submitted', AWAITING_SECOND].includes(image.status));
export const activeAssets = (row) => row.assets.filter((image) => image.current);
export const firstApproval = (image) => image.reviews.findLast((review) => review.version === image.current?.id && review.requirement === 'second' && review.decision === 'Approved');


export function statusFor(row) {
  if (row.status === 'Completed') return 'Completed';

  if (!row.designerId) return 'Available';

  const assets = activeAssets(row);

  if (!assets.length) return 'In Progress';

  const requiredFormats = FORMATS[row.module] || [];

  const allFormatsPresent = requiredFormats.every(
    ([format]) => assets.some(
      (asset) => asset.format === format
    )
  );

  if (
    allFormatsPresent &&
    assets.every((asset) => asset.status === 'Approved')
  ) return 'Approved';

  if (
    assets.some((asset) => asset.status === AWAITING_SECOND)
  ) return AWAITING_SECOND;

  if (
    assets.some((asset) => asset.status === 'Approved')
  ) return 'Partially Approved';

  if (
    assets.some((asset) => asset.status === 'Revision Required')
  ) return 'Revision Required';

  if (
    assets.some((asset) => asset.status === 'Rejected')
  ) return 'Rejected';

  if (
    assets.some((asset) => asset.status === 'Submitted')
  ) return 'Submitted';

  return 'In Progress';
}

export function officialForm(user, row, settings) {
  if (user.id !== row.designerId || user.role === 'Viewer' || row.status !== 'Approved' || statusFor(row) !== 'Approved') return '';
  return row.module === 'DTOD' ? DTOD_FORM : row.module === 'Shopping Guide' ? settings.form : '';
}

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export function requireCondition(condition, status, message) {
  if (!condition) throw new HttpError(status, message);
}

// ── Volunteer Hub access (the whole site) ─────────────────────────────
// Anyone in the VU Discord server with a volunteer role (Storyteller, Moderator, Designer, Producer, Staff),
// the coordinators, the owner, or anyone with Design Hub access may use the Volunteer Hub.
// The Design Hub itself still requires access() above (the Designer role or an approved account).
export const imvuNames = () => {
  const out = new Map();
  for (const part of cfg('ALLOWED_USERS').split(/[,\n;]+/)) {
    const [id, name] = part.split('=').map((value) => (value || '').trim());
    if (/^\d+$/.test(id || '') && name) out.set(id, name.slice(0, 40));
  }
  return out;
};
export const ROLE_KEYS = { storyteller: 0, moderator: 1, designer: 2, producer: 3, staff: 4 };
export function volunteer(user) {
  if (!user) return null;
  if (isGuest(user.id)) return { id: user.id, name: user.discordDisplayName || user.name, avatar: user.avatar, owner: false, admin: false, designer: true, guest: true,
    roles: { storyteller: true, moderator: true, designer: true, producer: true, staff: false } };
  const owner = list(cfg('VH_OWNER_IDS')).includes(user.id);
  const roles = Array.isArray(user.roles) ? user.roles : [];
  const coordinator = !!user.member && list(cfg('VH_ADMIN_ROLE_IDS')).some((role) => roles.includes(role));
  const admin = owner || coordinator || list(cfg('VH_ADMIN_IDS')).includes(user.id);
  const named = imvuNames().has(user.id);
  const volunteerRoles = list(cfg('VOLUNTEER_ROLE_IDS'));
  const hasRole = user.member && volunteerRoles.some((role) => roles.includes(role));
  const design = access(user);
  if (!admin && !named && !hasRole && !design) return null;
  if (!user.member && !admin && !named && !isAllowlisted(user.id)) return null;
  const has = (key) => roles.includes(volunteerRoles[ROLE_KEYS[key]]);
  return {
    id: user.id, name: imvuNames().get(user.id) || user.discordDisplayName || user.name, avatar: user.avatar,
    owner, admin, designer: !!design,
    roles: { storyteller: has('storyteller'), moderator: has('moderator'), designer: has('designer') || (!!design && !has('staff')), producer: has('producer'), staff: has('staff') },
  };
}
