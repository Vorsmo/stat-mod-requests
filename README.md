# VORSMO'S Tank Mod Requests — v1.3.1 Automatic XML Forge

Next.js + Supabase request system for a World of Tanks stream.

## Core behavior
- English is the default UI language with EN/PL switching.
- tanks.gg supplies the viewer-facing tank directory and verified base statistics.
- No fabricated fallback statistics are used.
- Viewer flow: Tank → Modifications → Details → Tank Preview → Confirm → Submit.
- `/queue` is public. Vorsmo unlocks owner controls with server-side `ADMIN_KEY`.
- Owner mode can approve/reject/edit/delete requests and compile approved requests into WoT XML.

## Automatic XML Forge — no manual XML upload

This build contains the WoT XML dataset supplied for the offline game build directly inside the deployment:
- **1,299 vehicle XML definitions**
- **77 nation component XML files**
- **11 nations**

The source is split into compressed nation packs under `data/wotxml/` so the server only opens the nation data required by the selected requests.

Vorsmo no longer imports XML files in the browser. In Owner Mode:
1. Open **XML Forge**.
2. Select the approved/in-progress requests that should exist together.
3. Click **Check automatic XML plan**.
4. The website resolves each tanks.gg vehicle to its exact internal WoT XML file.
5. It reads that vehicle's own chassis, turret, gun and shared-component references.
6. It maps each requested statistic to the correct vehicle-local or shared XML node.
7. When the plan is safe, click **Generate merged WoT XML ZIP**.

The exported ZIP preserves original WoT relative paths and includes `VORSMO_XML_MANIFEST.json` describing every edit.

## How vehicle/module resolution works

The resolver does not choose a component merely because a number matches.

It uses:
- nation,
- tank name + tanks.gg slug,
- tier,
- class,
- internal WoT vehicle aliases,
- a multi-stat signature from the cached tanks.gg profile,
- and the actual module names referenced inside the resolved vehicle XML.

For gun edits, for example, the system resolves:

`tanks.gg tank → exact vehicle XML → active turret/gun candidate → exact shared gun entry → linked shell entries`

Vehicle-local gun fields such as reload, aim time, dispersion, ammo capacity, clip data and pitch limits are edited in the selected tank's own XML where those overrides exist. Shared shot/shell data such as penetration, shell velocity and damage are followed through the exact gun reference into `components/guns.xml` / `components/shells.xml`.

Total vehicle HP is handled as a derived WoT value: the generator preserves active turret HP and adjusts hull HP so the requested **total** tank health is correct.

## Conflict safety

XML Forge is a batch compiler.

If several requests modify the same shared file, e.g. `ussr/components/guns.xml`, the file is loaded once and all non-conflicting node edits are merged into that one output file.

- Different nodes in one file → **merged automatically**.
- Same exact node + same requested value → **deduplicated**.
- Same exact node + different requested values → **true conflict; export is blocked** and the owner panel shows the involved requests/node.

There is no safe way for one XML node to simultaneously contain two different values, so contradictory same-node edits are never silently overwritten.

## Supported XML mappings

Validated mappings include:
- Total Health
- Top / reverse speed
- Track health and tank traverse
- Terrain resistance / movement dispersion
- Stationary / moving camouflage
- Engine power / engine health / fire chance
- Fuel-tank health
- Radio range
- Reload time
- Aim time
- Gun dispersion and dispersion factors
- Ammo capacity
- Clip size / intra-clip reload
- Penetration
- Shell velocity / max range
- Damage / module damage
- Gun elevation / depression
- Turret traverse
- View range

Derived or structurally ambiguous tanks.gg statistics continue to fail closed instead of guessing.

## Deploy
1. Create a Supabase project.
2. Run `supabase/schema.sql` in Supabase SQL Editor.
3. Copy `.env.example` to `.env.local` and fill the values.
4. Set a long random `ADMIN_KEY` locally and in Vercel.
5. `npm install`
6. Optional dataset check: `npm run verify:xml`
7. `npm run build`
8. Deploy to Vercel.

No `jszip` dependency is used. XML Forge uses the included ZIP reader/writer based on Node's built-in `zlib`.

### Vercel note
`next.config.mjs` explicitly traces `data/wotxml/**/*` into the XML API routes, so the bundled vehicle/component database is available to the server-side generator after deployment.

## Resolver hardening update

- Tank nation, tier, and class are now hard identity constraints. A request can no longer silently fall back to a different tier/class vehicle XML.
- Exact public/internal aliases are resolved before fuzzy matching (for example `e-50-m` -> `G73_E50_Ausf_M`).
- Production definitions are preferred over 7x7/training/event clones unless the request explicitly names a variant.
- Ambiguous low-confidence mappings fail closed instead of editing the wrong vehicle.
- Top-speed edits also update detailed-physics `smplFwMaxSpeed` mirrors.
- Engine-power edits also update the selected vehicle's detailed-physics `smplEnginePower` mirror.
- `npm run verify:resolver` checks all 1299 indexed vehicles plus a full E 50 M regression compile.

## Advanced gun & ammunition update

The request editor now reads the active gun directly from the bundled WoT XML database and exposes XML-aware controls in addition to the normal tanks.gg stat list.

### All three ammunition slots
Each of the active gun's first three shell slots is shown independently. Viewers can modify, per slot:
- damage,
- penetration,
- module damage,
- shell velocity,
- maximum range.

The request stores the shell slot **and the exact shell internal ID**. During export XML Forge resolves the vehicle and active gun again and verifies that the slot still points to the same shell. If it does not, export fails closed instead of changing a different shell.

### Gun sound / firing effect
The dropdown is populated from real `<effects>` values found in the bundled nation gun components, but the selected sound is written as a **vehicle-local override** in the selected tank's active gun block: `turrets*/<turret>/guns/<gun>/effects`. This prevents changing every other tank that happens to share the same component gun. If a paired `*_siege_mode.xml` runtime definition exists, the same effect is mirrored there when the active gun maps uniquely.

### Firing-mode conversion
The request editor supports:
- Single shot → Regular Autoloader
- Single shot → Burst Autoloader
- Single shot → Autoreloader
- Regular Autoloader ↔ Burst Autoloader
- Autoloader → Single shot
- Autoreloader → Single shot
- Autoloader ↔ Autoreloader

For **single-shot → autoloader/autoreloader**, the viewer must explicitly provide:
- full clip reload,
- intraclip reload,
- clip size.

When **Burst Autoloader** is selected, the viewer must additionally provide:
- **burst shells per shot** (`burst/count`, whole number, at least 2 and not greater than the clip size),
- **burst rate** (`burst/rate`, positive whole-number WoT XML rate; e.g. `120` means 0.5 s between burst shells).

Burst mode is written vehicle-locally as a sibling immediately after `<clip>`:
```xml
<clip>...</clip>
<burst>
  <count>2</count>
  <rate>120</rate>
</burst>
```
Both burst values use the same packed integer scalar types used by native WoT burst definitions. Regular autoloader behavior is unchanged and contains no vehicle-local `<burst>` section.

The generator writes/removes the actual `clip` / `burst` / `autoreload` structures in the selected vehicle gun XML. It deliberately preserves the existing `reloadEffect` animation field instead of inventing a preset that may not exist in the exact client build. For a new autoreloader, the supplied full clip reload is divided into equal shell-reload stages because the request supplies one total reload value rather than a separate stage curve.

When converting a loader/reloader back to single shot, the `clip` and `autoreload` subtrees are removed. The existing `reloadTime` remains the resulting single-shot reload unless the request also includes a normal Reload time modification.

### Conflict behavior for advanced edits
Advanced edits use the same XML-node conflict engine as the rest of XML Forge:
- different shell slots/nodes → merged,
- same node + same value → deduplicated,
- same node + different values → export blocked,
- removing a firing-mode subtree while another selected request edits inside that subtree → export blocked.

Run `npm run verify:advanced` for the original advanced-gun regression suite and `npm run verify:burst` for regular/burst autoloader structure, required-field validation, native packed types/order and native burst detection.

## Universal advanced-controls resolver fix

This build removes the fragile requirement that Tanks.gg must expose enough matching gun stats before the advanced XML editor is shown.

- Multi-gun tanks now fall back deterministically to the WoT XML top configuration: latest/upgraded turret, then production gun, gun level, price, and XML progression order.
- Nation-pack deployment tracing now includes `data/wotxml/**/*` for every server route, so UK/Poland/etc. packs cannot be omitted from the `/api/tanks/[slug]` deployment bundle.
- The tank profile route explicitly uses the Node.js runtime because the built-in XML database is filesystem-backed.
- Exact internal IDs beat inherited/StoryMode aliases, and StoryMode/training/event variants are filtered more aggressively.
- Gun sound changes are vehicle-local `turrets*/<turret>/guns/<gun>/effects` overrides; paired siege-mode definitions are mirrored when safely mappable.
- `npm run verify:advanced-all` verifies advanced controls across every bundled vehicle definition and includes public-name regressions for Centurion Action X, 40TP, and BZ-79.

## Existing-request compatibility repair

Requests created by earlier resolver builds can contain a stale stored shell ID if the old build selected a stock/wrong gun. XML Forge now revalidates those requests against the corrected active gun. It first preserves an exact stored shell ID when still valid; otherwise it safely repairs by shell slot + the original value the viewer saw, with a unique-value fallback. If the evidence is ambiguous, export still fails closed rather than guessing.


## Full project audit fix: canonical component paths

The previous component detector used filename keywords. In a multi-request batch that could misclassify normal vehicle files such as `uk/GB26_Birch_Gun.xml`, `uk/GB31_Conqueror_Gun.xml`, `uk/GB87_Chieftain_T95_turret.xml`, and `uk/GB88_T95_Chieftain_turret.xml` as component files. Depending on request/source order, XML Forge could therefore parse a vehicle as `components/guns.xml` or `components/turrets.xml`, making shell/effects mappings appear randomly unavailable.

Component identification is now exact and canonical only:
- `components/guns.xml`
- `components/shells.xml`
- `components/engines.xml`
- `components/turrets.xml`
- `components/radios.xml`
- `components/fuelTanks.xml`
- `components/chassis.xml`

Vehicle filenames can no longer hijack component resolution. `scripts/verify-batch-regressions.mjs` specifically compiles a mixed UK/Poland/China batch containing the problematic UK filenames, three stale Centurion AX shell requests, and a gun `<effects>` edit.


## Runtime-safe package / stale override protection

A native WoT autoloader does **not** require `components/guns.xml` to contain `clip`. AMX 50 B, TVP T 50/51 and Progetto 65 keep `reloadTime`, `clip/count`, `clip/rate` and autoreloader stage data in the vehicle-local gun block. Therefore a Leopard 1 single-shot → autoloader + local gun effect request correctly produces a Leopard vehicle XML and does not need a new `guns.xml` unless another selected statistic edits shared gun/shell data.

The generated download now contains `INSTALL_VORSMO.bat` / `INSTALL_VORSMO.ps1` plus a canonical `payload/scripts/item_defs/vehicles/...` tree. The installer:
- backs up overwritten files,
- remembers which XML files the previous VORSMO batch installed,
- removes obsolete VORSMO-owned files on the next install,
- detects legacy `guns.xml` / `shells.xml` overrides from pre-state builds and offers to back them up and remove them when the new batch does not need them.

When a batch truly modifies shared `guns.xml` or `shells.xml`, both are included as a matched pair from the same bundled snapshot. Shared component replacement is global and therefore requires the built-in XML snapshot to match the active WoT build.

Burst autoloaders are now a supported native schema (`clip` + sibling `burst`). Other special gun mechanics (`dualGun`, `twinGun`, `autoShoot`, `controllableReload`, charge/mechanics blocks, etc.) are not force-converted to ordinary magazine modes. Firing-mode conversion still fails closed for those unsupported schemas. Vehicle-local advanced edits are mirrored into a paired `*_siege_mode.xml` definition when the same gun can be mapped uniquely.

See `RUNTIME_SAFETY_AUDIT.md` and run `npm run verify:runtime` for the dedicated runtime-safety regression suite.

## v1.3.1 public vehicle identity hardening

Page-2 XML detection now supports public tank names that are intentionally unrelated to their internal WoT XML ids (for example Hurricane -> `Pl21_CS_63_OSP3`). Internal IDs discovered from Tanks.gg are carried into request metadata and reused by XML Forge. Known renamed clones/reskins have deterministic aliases, while the existing ambiguity guard remains in place for genuinely unresolved vehicles. See `VEHICLE_IDENTITY_FIX.md`.
