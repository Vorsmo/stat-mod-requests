# VORSMO XML Forge — runtime safety audit

This build was produced after auditing the request UI, vehicle resolver, built-in XML index, packed-XML reader/writer, XML planner/compiler, shared component merge path and ZIP generation path together.

## Why a Leopard 1 firing-mode request does not generate `guns.xml`

This is intentional and matches the supplied native WoT definitions. Native magazine structure is stored in the vehicle's active gun block:

- `reloadTime`
- `clip/count`
- `clip/rate`
- optional `autoreload/reloadTime`

Native AMX 50 B, TVP T 50/51 and Progetto 65 use this vehicle-local structure. Their shared `components/guns.xml` entries do not contain the magazine structure. Therefore Leopard 1 single-shot → autoloader is compiled into `germany/G89_Leopard1.xml`. A `guns.xml` file should only be emitted when a requested statistic actually belongs to shared gun data (for example shell penetration/velocity).

## The real stale-file failure mode

A downloaded ZIP can overwrite files but cannot delete a `components/guns.xml` or `components/shells.xml` left behind by an older XML Forge batch. WoT will continue loading that stale override even if the new request is vehicle-local.

The supplied full XML dataset was searched in full and contains no `Hell_Boss` identifier, while the reported running-client log referenced `_128mm_KwK44_L55_Hell_Boss`. That means the running component state was not the same as the current bundled snapshot: either a stale override was still active or the active game build contains component data not present in the supplied snapshot.

The generated package therefore now contains a state-tracked installer. It backs up and removes files owned by the previous VORSMO batch. On first use after legacy builds it explicitly detects `guns.xml`/`shells.xml` overrides for affected nations and asks to back them up and remove them when the current batch does not need them.

## Shared component closure

When a request truly edits `components/guns.xml` or `components/shells.xml`, the runtime package now contains both files as a matched pair from the same XML snapshot, even if only one contains changes. This prevents a newly generated `shells.xml` from being combined with a different/stale `guns.xml`, or vice versa.

Shared component replacement still requires the bundled snapshot to match the active WoT build. A hosted website cannot inspect the currently running client's packaged resources. If the game build changes, rebuild the site's XML dataset from that exact build before installing shared-component modifications.

## Firing-mode schema safety

The XML corpus contains several mechanics beyond ordinary single-shot/autoloader/autoreloader guns. Native **burst autoloaders are now explicitly supported** because the supplied corpus shows a stable vehicle-local schema: a normal `clip` element followed immediately by a sibling `burst` element containing integer `count` and integer `rate`.

Other mechanics such as dual guns, twin guns, automatic-fire definitions, controllable reloads and charge/mechanics blocks remain fail-closed. The build blocks firing-mode conversion for those unsupported schemas rather than guessing.

For normal magazine conversions, new `clip`, optional `burst`, and `autoreload` elements are inserted in the same structural neighbourhood/order as native WoT definitions (before model/effect/customization blocks). Burst requests require both `burst/count` and `burst/rate`, with `burst/count >= 2`, `burst/count <= clip/count`, and a positive integer rate. The compiler no longer invents or changes `reloadEffect` animation names during mode conversion; those are visual-only and may differ between client builds.

## Alternate runtime vehicle definitions

The corpus includes paired `*_siege_mode.xml` definitions. Vehicle-local advanced gun edits are mirrored into the paired runtime definition when the same active gun can be mapped uniquely. If the pair cannot be mapped safely, the request is blocked instead of generating a partially modified tank that changes behaviour when switching modes.

## Existing packed-XML guarantees

- all 1376 bundled packed XML files no-op decode/encode byte-identically;
- unrelated nodes are checked for semantic changes during compilation;
- modified vehicle gun names are verified against the nation gun component;
- firing-mode shapes are validated before download;
- shared gun/shell pairs are checked for invalid references before download;
- exact same-node request conflicts remain blocked.

