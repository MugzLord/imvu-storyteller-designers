# IMVU Storytellers Designers Hub

The hub uses the existing Netlify Functions and Discord OAuth application. It manages DTOD and Shopping Guide assignments, design submissions, reviews, and notifications.

## Access and configuration

- Keep the existing Discord client, guild, session secret, and production OAuth callback (`/api/callback`). To test on a preview hostname, add that hostname's exact HTTPS `/api/callback` URL to the same Discord application's redirect list. Do not remove the production entry.
- The first ID in `ADMIN_DISCORD_IDS` is the protected owner. Only the owner can appoint or remove Admins and assign their permissions. Admins with **Manage user roles** may change eligible members' Designer, Reviewer, or Viewer roles through **Admin → Users & Permissions**, but cannot change their own access or that of other Admins. A member appears in that directory after attempting to sign in. `REVIEWER_DISCORD_IDS` and `VIEWER_DISCORD_IDS` continue to grant eligibility and set default roles. Other guild members still need a role from `DISCORD_ROLE_IDS` when it is set; a non-Admin role override does not grant Discord access.
- **My Profile → Edit Profile** sets a preferred display name, or uses the Discord server nickname or Discord display name when not set. Discord usernames, IDs, and avatars remain separate from editable names. Name, role, and permission changes are recorded in the Activity Log by Discord ID.
- Sessions retain the existing 24-hour lifetime, with Discord access checked again at most five minutes after the latest successful check when the app is active. Sessions issued before the update must sign in once again because those sessions cannot be revalidated.
- The owner can configure the Shopping Guide official form in **Admin → System settings**. The button stays hidden until a URL is configured and the assignment is fully approved. DTOD's form is configured separately.
- A reviewer can make a final decision or record a first approval and request another reviewer. Images awaiting a second approval are excluded from Shopping Guide bulk approval and must be reviewed individually by a different eligible reviewer.
- Bulk imports use the selected reporting month and year and require a valid week and deadline for each theme. An Admin who has import permission but not deadline permission can preview the parsed deadlines but cannot publish them.
- Team Contributions and My Contributions report assignment progress for the current month across DTOD and Shopping Guide. Designs Approved and Works in Progress count assignments, and Contributors counts unique Discord accounts.

## Data and verification

- Netlify Database holds shared records and audit history. Netlify applies migrations at deploy time. Netlify Blobs stores original images and previous versions. Individual images can be up to 15 MiB; the hub does not resize, crop, or recompress them. Both services draw on the site's usage allowance; no external storage service or separate application is required.
- On the first authorised production visit, the hub imports saved legacy records from Netlify Blobs without deleting or rewriting the old store. It excludes unchanged starter records and does not copy production data into the preview. An Admin with assignment permission can link legacy display-name assignments to their actual Discord users.
- Production schedules reminders for the day before and the day of a deadline, in UTC. Browser push is optional per device and depends on browser permission and compatibility. Scheduled push delivery runs on production; in-app deadline reminders appear in the preview when the user opens the hub.
- Use a non-production preview to verify sign-in, the four roles and delegation, concurrent claims, image review and original download, and responsive navigation before publishing. The preview hostname must be authorised in Discord before real accounts can sign in there.
