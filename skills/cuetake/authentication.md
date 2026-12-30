# Login before recording

Capture runs in an isolated browser that does not inherit the user's Chrome login. A named Auth profile restores a session the user has authorized for the demo.

1. Run `login <profile> <login-url>` in the background. It opens a separate browser window; nothing is recorded.
2. The user completes the login, SSO and 2FA included, then closes the window. The command then saves the profile and prints `saved: true`.
3. Record with `record <scenario.mjs> --auth-profile <profile>`.
4. In the Scenario's `prepare`, wait for something only a signed-in page shows. If it is absent, or the site redirects to sign-in, fail there and renew the profile: never record the login itself.

A saved profile proves only that state exists; the application decides whether the session is still valid.

## Keeping it safe

- Profiles live in `~/.local/share/cuetake/auth/<profile>.json` (or `CUETAKE_AUTH_DIR`), readable only by the user. They hold reusable session secrets, unencrypted.
- Never commit one, include it in a shared Take, print its tokens or paste its contents into a message. Never read the user's own Chrome profile.
- Credentials and copied browser state never go into a Scenario.
- `uninstall --auth` deletes every profile.

## What a profile cannot do

It restores cookies, localStorage and IndexedDB (Playwright's `storageState`). SessionStorage, device-bound sessions, passkeys, a CAPTCHA inside a form and some anti-automation SSO flows need another way in: ask the user. A Cloudflare check needs no profile ([SKILL.md](SKILL.md#what-a-recording-can-give-away-or-set-off)).
