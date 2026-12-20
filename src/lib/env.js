// Holds the Cloudflare bindings for the current request, so library code can reach them.
let current = { env: {} };
export const setRuntime = (value) => { current = value; };
export const runtime = () => current;

// Settings that are not secret. Each can be overridden by a Cloudflare variable of the same name.
const DEFAULTS = {
  DISCORD_CLIENT_ID: '1578804798176886945',
  DISCORD_GUILD_ID: '982013505827909652',
  // Design Hub: who may open it (Designer role) and its owner.
  DISCORD_ROLE_IDS: '1563236751533936711',
  ADMIN_DISCORD_IDS: '1010932850662576138',
  ALLOWED_DISCORD_USER_IDS: '',
  REVIEWER_DISCORD_IDS: '',
  VIEWER_DISCORD_IDS: '',
  // Volunteer Hub: who may log in, its owner and coordinators, and optional IMVU names.
  VOLUNTEER_ROLE_IDS: '1136748422330863737,1211780991065264170,1563236751533936711,1577035737344512161,990787090688131072',
  VH_OWNER_IDS: '1010932850662576138',
  VH_ADMIN_IDS: '562035098745176099,1359266751119884390',
  ALLOWED_USERS: '',
  // Hidden view-only guests: see every page, change nothing, and appear in no list (only in the owner's activity log).
  GUEST_DISCORD_IDS: '1267679204934156330,860971815665139763',
  SITE_URL: 'https://imvu-volunteers-hub.pages.dev',
  // Closed to everyone but the owner (VH_OWNER_IDS). Set the Cloudflare variable HUB_LOCKED to "off" to reopen.
  HUB_LOCKED: 'on',
};
// Order: a Cloudflare variable, then settings copied from the old Netlify site during the move, then the defaults above.
export const cfg = (name) => {
  const value = typeof current.env?.[name] === 'string' ? current.env[name].trim() : current.env?.[name];
  if (typeof value === 'string' && value !== '') return value;
  const imported = current.imported?.[name];
  if (typeof imported === 'string' && imported !== '') return imported;
  return DEFAULTS[name] ?? '';
};
