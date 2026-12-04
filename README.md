# Assignment Tracker (DTOD + Shopping Guide) – setup (Netlify + Discord login)

## 1. Create the Discord app (free, ~3 min)
1. Go to https://discord.com/developers/applications → **New Application**.
2. Open **OAuth2**. Copy the **Client ID**, and **Reset Secret** to copy the **Client Secret**.
3. Under **Redirects**, add:  `https://YOUR-SITE.netlify.app/api/callback`
   (use the real site name from step 3 below; you can come back and add it after deploying).

## 2. Collect your IDs
Discord → Settings → Advanced → turn on **Developer Mode**. Then right-click to **Copy ID**:
- the **server** icon → server ID
- your **own name** → your user ID (you become admin)
- the **role** that's allowed to edit → role ID (you gave 1563236751533936711)

## 3. Deploy to Netlify
Drag-and-drop does NOT install the dependency the functions need, so use one of these:

**Option A – GitHub (easiest long-term)**
1. Create a free GitHub account/repo and upload this whole folder.
2. In Netlify: **Add new site → Import an existing project → GitHub** → pick the repo → Deploy.

**Option B – Netlify CLI**
```
npm install -g netlify-cli
cd dtod-tracker
npm install
netlify login
netlify deploy --prod
```
(choose "Create & configure a new project" when asked)

Rename the site under **Site configuration → Change site name** → `yourteam-dtod.netlify.app`.

## 4. Add settings in Netlify
**Site configuration → Environment variables**, add:

| Name | Value |
|---|---|
| `DISCORD_CLIENT_ID` | from step 1 |
| `DISCORD_CLIENT_SECRET` | from step 1 |
| `DISCORD_GUILD_ID` | server ID |
| `DISCORD_ROLE_IDS` | `1563236751533936711` (several roles: comma-separated; leave empty = any server member) |
| `ADMIN_DISCORD_IDS` | your user ID (several: comma-separated) |
| `SESSION_SECRET` | any long random text (32+ characters) |

Then **redeploy** (Deploys → Trigger deploy) so the settings apply.

## 5. Test
Open your site → **Log in with Discord** → approve. Someone without the role should see "Access not granted".

## Notes
- Admins (the IDs above) can add/remove themes and reset; everyone with the role can edit designers/statuses.
- Logins last 24 hours, so a removed role takes up to a day to stop working.
- The page refreshes every 10 seconds, so edits appear for others within a few seconds.
- Data is stored in Netlify Blobs (included on the Free plan, drawing from the 300 monthly credits).
- Boards (tabs at the top): DTOD and Shopping Guide come ready-made; admins can add more with "Add board". Each board has its own themes, designers and stats. "Clear assignments" only clears the board you're viewing.
- The tracker isn't tied to one month: admins add themes for any week and date, they're grouped by month and week, and a month filter sits next to Print.
- Starting data = the December 2026 assignments; it's used until the first edit is saved.
