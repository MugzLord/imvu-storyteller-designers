# IMVU Storytellers Designers Hub

A private platform for managing creative assignments, design submissions, reviews and team contributions.

**Access requires an authorised Discord account.**

The hub accepts users with the authorised Storytellers Designers Discord role, as well as accounts listed in the server-side `ALLOWED_DISCORD_USER_IDS` environment variable. Set it in the Functions scope as a comma-separated list of Discord User IDs. Surrounding spaces and empty entries are ignored. Leaving the variable unset adds no access.

Allowlisted accounts still sign in with Discord, but do not need to belong to the server. The allowlist does not grant administrative privileges or change existing application roles and permissions. Existing owner, delegated administrator, reviewer, and viewer access rules remain in place. Removing an ID blocks access on the next protected request after the configuration is deployed, unless the account still qualifies through an existing access rule.
