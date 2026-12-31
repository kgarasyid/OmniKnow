# User/Admin login with Supabase Auth

This feature was tested on Vercel Preview and can be enabled on Production with environment-specific variables. Use `AUTH_LOGIN_METHOD=password` while SMTP is unavailable; the email-code option remains available for later.

## Flow

1. An administrator manually creates an email user with a strong password and confirmed email in **Supabase → Authentication → Users**. Do not use the invitation option for this no-SMTP flow.
2. In the default `allowlist` mode, the administrator adds that user's immutable Supabase Auth UUID to the allowlist for the intended Vercel environment. With `AUTH_USER_ACCESS=all_authenticated`, a newly created Supabase Auth account can sign in as User without another Vercel change. Add the UUID to the admin list only if that person should manage the CMS.
3. The user opens the OmniKnow URL and enters their email and password. There is no public registration form. Supabase Auth verifies the password; OmniKnow never stores it.
4. A User can view the dashboard and its report APIs. An Admin can also open `/cms` and use its API. All application pages and assets require a session. Logout clears the browser cookie.

## Supabase setup

- Use the existing OmniKnow Supabase project (`xypuhvuthmtgvlpbnmtv`), or a separate Preview project if real records must be isolated. This code does not create or alter database tables or RLS policies.
- In **Authentication → Sign In / Providers**, keep the Email provider enabled and disable **Allow new users to sign up**. Verify this setting before enabling `all_authenticated`: that mode admits every account that can authenticate in this Supabase project, including existing accounts. Only administrators should create users through the Supabase dashboard. Do not give users the `service_role` key.
- For the no-SMTP flow, use **Authentication → Users → Add user → Create new user**, set a strong unique password, and confirm the email as an explicit admin action after verifying that the address belongs to the intended person through an existing trusted channel. Share the initial password directly with that person through a trusted channel, never in Git or this chat. Password recovery emails will not work for non-team mailboxes without custom SMTP; an administrator must reset forgotten passwords manually.
- In `allowlist` mode, copy each created user's **User UID**, not an organization slug, project ref, email address, or API key. Start with a User-only allowlist if no Admin has been approved. Once designated, an Admin UID must appear in both allowlists. In `all_authenticated` mode, no User UID list is needed; only designated Admin UIDs go in `AUTH_ADMIN_USER_IDS`.
- Use a Supabase **publishable key** for `SUPABASE_AUTH_KEY`. This is distinct from the existing server-only `SUPABASE_SERVICE_ROLE_KEY`. Never place the service-role key in browser code or in this Auth setting.

### Ganti password

- Dengan `AUTH_LOGIN_METHOD=password`, user yang sudah masuk dapat membuka **Akun Saya → Ganti password** di sidebar. **Keluar akun** ada dalam menu yang sama, dipisahkan garis. Form hanya meminta password sekarang dan password baru dua kali; email akun berasal dari sesi login yang ditandatangani server. Server memverifikasi password sekarang ke Supabase dan memastikan User UID yang dikembalikan sama dengan sesi aplikasi sebelum memperbarui password. Setelah berhasil, cookie aplikasi dihapus dan user masuk kembali. Sesi lama tanpa email perlu login ulang sebelum mengganti password. Fitur ini tidak berlaku untuk login Microsoft atau email-code.
- Password baru minimal 12 karakter di aplikasi, dan Supabase dapat menerapkan aturan tambahan. Password tidak disimpan di Git, browser storage, maupun cookie aplikasi.
- Pemulihan password mandiri belum tersedia. Jika user lupa password sekarang, admin memverifikasi identitasnya melalui kanal tepercaya lalu mereset password di Supabase.

### Email-code option for later

- Set `AUTH_LOGIN_METHOD=otp` once custom SMTP is configured and email delivery works. In **Authentication → Email Templates**, make the Magic Link template deliver `{{ .Token }}` as the one-time code. Supabase restricts template editing for new Free-tier projects using its default mail sender.
- Supabase's default email sender is restricted to project team addresses and rate-limited. For email addresses outside the project team or any real rollout, configure custom SMTP in Supabase Auth first.

## Vercel environment variables

Open the existing Vercel project `omniknow` → **Settings → Environment Variables**. Scope these variables to the intended environment: **Preview** for the `manda` branch or **Production** for `https://omniknow.vercel.app`. The key and session secret must use type **Secret**. The others can use **Config**. Set all variables before setting `AUTH_MODE=supabase`, since incomplete configuration denies all access with HTTP 503.

| Variable | Value |
| --- | --- |
| `AUTH_MODE` | `supabase` |
| `AUTH_USER_ACCESS` | `allowlist` (default), or `all_authenticated` to let every authenticated Supabase account enter as User |
| `AUTH_LOGIN_METHOD` | `password` without SMTP; `otp` after SMTP and email templates are ready |
| `AUTH_ORIGIN` | Exact HTTPS origin of the site users will open, with no path or trailing slash |
| `SUPABASE_URL` | Existing project URL, `https://xypuhvuthmtgvlpbnmtv.supabase.co` |
| `SUPABASE_AUTH_KEY` | Project publishable key (`sb_publishable_...`) |
| `AUTH_SESSION_SECRET` | Fresh random secret of at least 43 characters; generate at least 32 random bytes |
| `AUTH_ALLOWED_USER_IDS` | Comma-separated Supabase Auth User UUIDs allowed to see the site; required only in `allowlist` mode |
| `AUTH_ADMIN_USER_IDS` | Comma-separated UUIDs allowed to manage CMS; in `allowlist` mode they must also be in `AUTH_ALLOWED_USER_IDS`; omit until an Admin is approved |

In `allowlist` mode, the app checks the allowed IDs on every request. In `all_authenticated` mode, Supabase verifies the email/password or email code at sign-in; the signed app session then lasts up to one hour, so deleting or disabling an account in Supabase does not immediately revoke an existing app session. Rotate `AUTH_SESSION_SECRET` to invalidate all existing cookies. Changing Vercel variables needs a new deployment to take effect, but adding another Supabase account after `all_authenticated` is deployed does not. Login forms accept the exact origin of the deployment URL being visited, including its immutable Vercel URL or stable alias. `AUTH_ORIGIN` remains the configured default origin. The existing Supabase service-role key remains server-only for CMS and report reads.

## Verify the deployment

Run `npm run test:supabase-auth`, `npm run test:auth`, `npm run test:cms-auth`, `npm run build`, and `npm run check` locally. Then deploy the intended environment and check directly in a private browser window:

- Anonymous `/`, an asset URL, `/cms`, and report API return a login page or 401.
- Listed User signs in with a password and opens dashboard but receives 403 for `/cms` and `/api/cms/status`.
- Listed Admin opens dashboard and CMS; an unlisted user cannot enter even with a valid Supabase password.
- Logout removes access; for a Production rollout, confirm the main URL also requires login.

The tests use fictional accounts and mocked Supabase responses. They cannot prove real-user access or Vercel routing. Supabase Auth protects the Vercel app only: the repository's `deployment-data/` snapshots are still publicly downloadable while the GitHub repository is public. Before treating Production data as private, remove public copies and change repository access as appropriate.

References: [Supabase passwordless email](https://supabase.com/docs/guides/auth/auth-email-passwordless), [Supabase SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [Free-tier email template restriction](https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier), [Vercel environment variables](https://vercel.com/docs/environment-variables).
