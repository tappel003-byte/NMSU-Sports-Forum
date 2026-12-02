# To-do

Open items for NMSU Sports Forum, newest decisions first. Check items off (or delete them) when done.

## Next up
- [ ] **Turn on email for password resets** (owner + Claude, ~15 minutes).
  "Forgot your password?" then emails a reset link by itself; the admin Sign-in help request stays as a backup.
  1. Owner creates a free [Resend](https://resend.com) account (free tier: 100 emails/day).
  2. In Resend, add the domain `nmsusportsforum.com`; Resend lists a few DNS records.
  3. Owner adds those DNS records in Cloudflare (DNS for nmsusportsforum.com). Only the records Resend lists; nothing else changes.
  4. Owner creates a Resend API key and adds it in Cloudflare: Workers & Pages → nmsu-sports-forum → Settings → Variables and Secrets → `RESEND_API_KEY` (type **Secret**). Never paste it in chat.
  5. Set `MAIL_FROM` (e.g. `NMSU Sports Forum <noreply@nmsusportsforum.com>`) in `wrangler.jsonc` vars; deploy; test "Forgot your password?".

## Waiting on the owner
- [ ] **Recruits tab default year**: it opens on the current year (2026). Should Recruits open on the class being recruited now (2027) instead? Transfer portal stays on the current year.
- [ ] **Permission email to NM State** (Athletics Communications + University Archives): drafted in chat, on hold. Would allow importing past schedules and rosters for every sport, and offers members' help with their missing media guides.

## Check on the live site
- [ ] Tweet photos on recruit cards: a player whose card has a commitment tweet should show its photo (from Nov 17).
- [ ] iPhone home-screen app: grey band under the bottom bar after the keyboard closes should be gone.

## Maybe later
- [ ] Turn on "Always Use HTTPS" in the Cloudflare dashboard (SSL/TLS → Edge Certificates). The site already redirects to https on its own.
- [ ] Ask The Baseball Cube for a price on NM State baseball history data with permission to display it.
- [ ] Direct PDF upload for media guides (members screenshot pages for now).
