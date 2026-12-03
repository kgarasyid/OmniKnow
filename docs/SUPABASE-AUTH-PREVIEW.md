# User/Admin login with Supabase Auth (Preview)

This feature is implemented for the Vercel Preview deployment only. Keep `AUTH_MODE` unset on Production. The existing public site is unchanged until a separate Production release.

## Flow

1. An administrator creates or invites an email user in **Supabase → Authentication → Users**.
2. The administrator adds that user's immutable Supabase Auth UUID to the Preview allowlist. Add the UUID to the admin list only if that person should manage the CMS.
3. The user opens the Preview URL, enters their email, receives a one-time code, and enters the code. There is no public registration form or OmniKnow password.
4. A User can view the dashboard and its report APIs. An Admin can also open `/cms` and use its API. All application pages and assets require a session. Logout clears the browser cookie.

## Supabase setup

- Use the existing OmniKnow Supabase project (`xypuhvuthmtgvlpbnmtv`), or a separate Preview project if real records must be isolated. This code does not create or alter database tables or RLS policies.
- In **Authentication → Providers → Email**, disable new-user signups. Create/invite users through the Supabase dashboard. Do not give users the `service_role` key.
- In **Authentication → Email Templates**, make the Magic Link template deliver `{{ .Token }}` as the one-time code. Confirm the template actually reaches a test mailbox before inviting others. Supabase restricts template editing for new Free-tier projects using its default mail sender; if the template is locked, custom SMTP is required before this code-based flow can be activated.
- Supabase's default email sender is restricted to project team addresses and rate-limited. For email addresses outside the project team or any real rollout, configure custom SMTP in Supabase Auth first. SMTP is not yet configured for this Preview task.
- Copy each invited user's **User UID**, not an organization slug, project ref, email address, or API key.
- Use a Supabase **publishable key** for `SUPABASE_AUTH_KEY`. This is distinct from the existing server-only `SUPABASE_SERVICE_ROLE_KEY`. Never place the service-role key in browser code or in this Auth setting.

## Vercel Preview variables

Open the existing Vercel project `omniknow` → **Settings → Environment Variables**. Scope these variables to **Preview** (preferably the `manda` branch). The secret key and session secret must use type **Secret**. The others can use **Config**. Set all variables before setting `AUTH_MODE=supabase`, since incomplete configuration denies all access with HTTP 503.

| Variable | Value |
| --- | --- |
| `AUTH_MODE` | `supabase` |
| `AUTH_ORIGIN` | Exact HTTPS origin of the Preview URL that users will open, with no path or trailing slash |
| `SUPABASE_URL` | Existing project URL, `https://xypuhvuthmtgvlpbnmtv.supabase.co` |
| `SUPABASE_AUTH_KEY` | Project publishable key (`sb_publishable_...`) |
| `AUTH_SESSION_SECRET` | Fresh random secret of at least 43 characters; generate at least 32 random bytes |
| `AUTH_ALLOWED_USER_IDS` | Comma-separated Supabase Auth User UUIDs allowed to see the site |
| `AUTH_ADMIN_USER_IDS` | Comma-separated subset of those UUIDs allowed to manage CMS |

The app checks the allowed IDs on every request; changing the Vercel variables needs a new Preview deployment to take effect. Rotate `AUTH_SESSION_SECRET` to invalidate all existing cookies. Sessions last one hour. `AUTH_ORIGIN` must match the hostname used to submit login forms; a different Preview deployment URL needs its own origin setting or a stable Preview alias. The existing Supabase service-role key remains server-only for CMS and report reads.

## Verify Preview

Run `npm run test:supabase-auth`, `npm run test:auth`, `npm run test:cms-auth`, `npm run build`, and `npm run check` locally. Then redeploy Preview and check directly in a private browser window:

- Anonymous `/`, an asset URL, `/cms`, and report API return a login page or 401.
- Invited User receives a code and opens dashboard but receives 403 for `/cms` and `/api/cms/status`.
- Invited Admin opens dashboard and CMS; an unlisted user cannot enter even with a valid Supabase code.
- Logout removes access; confirm the Production URL still behaves as before.

The tests use fictional accounts and mocked Supabase responses. They cannot prove email delivery, Vercel routing, or real-user access. Supabase Auth protects the Vercel app only: the repository's `deployment-data/` snapshots are still publicly downloadable while the GitHub repository is public. Before treating Production data as private, remove public copies and change repository access as appropriate.

References: [Supabase passwordless email](https://supabase.com/docs/guides/auth/auth-email-passwordless), [Supabase SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [Free-tier email template restriction](https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier), [Vercel environment variables](https://vercel.com/docs/environment-variables).
