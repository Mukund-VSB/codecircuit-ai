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

This is a local development foundation, not a public multi-user release. Practice publishing now requires the admin role; evaluated attempts are private to their owner. All application tool APIs now require sign-in, including AI, execution, PDF extraction, model discovery and readiness checks. The health endpoint remains public. Production settings now enforce HTTPS origins, Secure cookies and encrypted PostgreSQL storage. Before deployment, finish hosted AI/execution providers, service quotas, and backup/recovery operations. Do not expose this development server publicly.

Accounts and project databases and backups are stored under ignored `runtime/`. They must not be committed to Git.

## Administrator publishing and attempts

The Question Builder is visible only to administrators, and the publishing endpoint enforces that role independently of the interface. Registration never grants it. A person with local machine access can explicitly preview a role change:

```powershell
.venv\Scripts\python.exe scripts/set_account_role.py YOUR_USERNAME admin
```

Repeat with `--confirm` to apply. Existing sessions for that account are revoked; sign in again. Use `user` instead of `admin` to remove administrator access.

Practice submissions and sample runs require sign-in. Every completed evaluation is stored under that account and the Practice screen shows the newest 100 results. Runner infrastructure failures are not recorded as student failures. History contains verdicts and test numbers, not submitted code, hidden inputs or expected outputs. It does not automatically rerun on refresh. An interrupted network request can have completed; refresh history before resubmitting.

The browser binds tool requests to the account shown in that tab. If a different account signs in through another tab, stale requests are rejected and the session is refreshed. Responses from an account that has since changed are discarded.
