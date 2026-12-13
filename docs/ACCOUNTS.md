# Local accounts foundation

Sign in or create an account in the application. Usernames use 3-32 letters, numbers or underscores (case insensitive); passwords use 12-128 characters. New accounts always have the user role. There is no password reset yet; keep your password safely.

Project list, read, create and update endpoints require a session. Projects are filtered by owner, including conflict checks. Sessions expire after eight hours, use HttpOnly/SameSite cookies, and logout revokes the server session. Passwords are salted and hashed with scrypt. Account attempts are limited to 20 per local client address per 15 minutes.

Browser drafts, chats and preferences use a separate storage prefix for each account. The optional sign-in checkbox copies earlier unassigned browser data without overwriting account data. Only select it for your own earlier work. Browser storage is not encrypted and is not protection from someone who controls your browser profile or computer.

## Existing projects

Earlier database projects remain unassigned; registering an account does not claim them. After creating your account, preview assignment from the project root:

```powershell
.venv\Scripts\python.exe scripts/claim_legacy_projects.py YOUR_USERNAME
```

Repeat with `--confirm` to create a consistent database backup in `runtime/backups` and assign all unowned projects to the chosen account. Already-owned projects are untouched. This is a local administrator command, not a web endpoint.

## Deployment status

This is a local development foundation, not a public multi-user release. Other tool APIs and question publishing still require authorization work. Admin publishing and user attempt ownership are next. Before deployment, require HTTPS/Secure cookies, deployment-specific allowed origins, service-wide access controls and limits, and backup/recovery operations. Do not expose this development server publicly.

Accounts and project databases and backups are stored under ignored `runtime/`. They must not be committed to Git.
