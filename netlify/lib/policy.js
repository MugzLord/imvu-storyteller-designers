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
export const isAllowlisted = (id) => typeof id === 'string' && /^\d+$/.test(id) && list(process.env.ALLOWED_DISCORD_USER_IDS).includes(id);
export const ownerId = () => list(process.env.ADMIN_DISCORD_IDS)[0];
export const clean = (value, length = 200) => typeof value === 'string' ? value.trim().slice(0, length) : '';
export const discordName = (user) => user.discordDisplayName || user.name;
export const displayName = (user) => user.preferredName ?? discordName(user);
export const validDate = (value) => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

export function access(user) {
  const allowlisted = isAllowlisted(user?.id);
  if (!user?.member && !allowlisted) return null;
  const owner = user.id === ownerId();
  const roles = list(process.env.DISCORD_ROLE_IDS);
  const admin = Array.isArray(user.permissions);
  const reviewer = list(process.env.REVIEWER_DISCORD_IDS).includes(user.id);
  const viewer = list(process.env.VIEWER_DISCORD_IDS).includes(user.id);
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
