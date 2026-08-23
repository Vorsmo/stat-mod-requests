# VORSMO'S Tank Mod Requests

Next.js + Supabase request system for a World of Tanks stream.

## What is important
- Tank directory is loaded server-side from tanks.gg (`/api/list` first, public `/list` scraper fallback).
- Detailed base statistics are loaded from the canonical tanks.gg tank page only when a tank is selected.
- There are **no fabricated / neutral / emergency statistics**. If a profile cannot be verified, the UI blocks that tank.
- Profiles are cached in Supabase for 7 days to reduce load and automatically refresh after balance changes.
- Viewer flow: Tank -> Modifications -> Details -> Tank Preview -> Confirm -> Submit.
- Public request queue: `/queue` (legacy `/admin` points to the same queue). Owner actions are hidden until Vorsmo authenticates with `ADMIN_KEY`.

## Deploy
1. Create a Supabase project.
2. Run `supabase/schema.sql` in Supabase SQL Editor.
3. Copy `.env.example` to `.env.local` and fill the values.
4. `npm install`
5. `npm run dev`
6. Push to GitHub and import to Vercel. Add the same environment variables in Vercel.

## Tanks.gg parsing
The parser follows the labels exposed on current tanks.gg tank pages: DPM, Damage, Penetration, Reload time, Clip size, Intra-clip reload, Aim time, Dispersion, Shell velocity, Top/Reverse speed, Power, Power/weight, traverse, armor, Health, View range, Radio range, etc.

Because tanks.gg is an external community website, markup/API changes can require parser updates. The app intentionally fails closed instead of inventing values.

## v1.1 UI / tanks.gg reliability update

- English is now the default UI language, with an EN/PL switch in the top-right corner.
- Tank selection remains on the selection screen and opens a detailed profile panel beside the list.
- The profile panel shows all verified statistics parsed from tanks.gg before the user proceeds to editing.
- The old blocking browser alert was removed; profile failures are displayed inline with a Retry action.
- The tanks.gg directory resolver now prioritizes canonical `/tank/<slug>` links and no longer treats numeric API IDs as canonical URL slugs.
- Profile loading tries both direct tanks.gg pages and a reader representation, then chooses the most complete verified result.
- No invented/neutral statistics are used when a profile cannot be verified.


## v1.3 — build preview + secure owner controls

- Added a full **Tank Preview** step before final submission. It renders every known tanks.gg stat with edited values highlighted as `old -> new`.
- Final submission now requires an explicit confirmation checkbox for the selected tank and requested values.
- `/queue` is a public community request queue. Viewers can see the public request ID, tank, requested changes and human-readable status.
- Admin actions are no longer exposed just because someone opens the queue. Vorsmo must unlock owner mode with `ADMIN_KEY`.
- `ADMIN_KEY` is verified only on the server. Successful login creates an HttpOnly, SameSite=Strict owner session cookie for 8 hours. The key is not stored in localStorage and is not sent with every action.
- Public API responses do **not** include the private database request UUID or `internal_notes`.
- Owner mode can change statuses, edit requested values, edit viewer context/name and keep private internal notes.
- Status labels are human-readable instead of raw values such as `under_review`.
- Added subtle page, button, selection, modal and status animations. No sounds are used and `prefers-reduced-motion` is respected.

### Owner key setup
Set a long random value as `ADMIN_KEY` in Vercel and in local `.env.local`. Do not use a short 4-digit PIN. If `ADMIN_KEY` is missing, owner mode remains locked instead of silently allowing admin actions. `ADMIN_PIN` is accepted only as a backwards-compatible fallback; new deployments should use `ADMIN_KEY`.


## v1.3 changes
- Full tanks.gg directory is shown when no filters are active; the previous 300-vehicle client cap was removed.
- Search uses React deferred rendering and off-screen tank rows use content-visibility for smoother interaction with 1,000+ vehicles.
- Owner-only permanent request deletion with a second destructive confirmation.
- Additional hover, click and filter transitions; no sounds.
