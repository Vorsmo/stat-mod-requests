# Vehicle identity resolver fix (v1.3.1)

This build fixes public tank names that do not resemble their internal WoT XML ids.

## Root cause

Some playable reskins/clones have identical statistics to a parent tank but a completely different public name. Example:

- Hurricane -> `Pl21_CS_63_OSP3`
- CS-63 -> `Pl21_CS_63`

A stat-only resolver cannot distinguish such pairs safely, so previous builds correctly failed closed with `Vehicle XML mapping is ambiguous`.

## Resolution order

The resolver now uses the following identity signals before fuzzy/stat matching:

1. internal WoT id discovered from Tanks.gg API/page metadata;
2. internal vehicle id persisted in request modification metadata after page-2 resolution;
3. deterministic public-name mappings for known renamed clones/reskins;
4. exact raw/internal aliases;
5. expanded public aliases;
6. stat/signature matching with the existing ambiguity guard;
7. unique locked-style clone tie-break when a public name has no useful internal-name overlap.

The nation/tier/class constraints remain hard constraints.

## Covered opaque public names

Regression tests include Hurricane, Monkey King, First Warrior, Peregrine, Alembic, Project ION, Miel, Forest Spirit, Nomad, CDT, Crocodile, Mars, White Dragon, Stone Sentinel, Vz. 55 Gothic Warrior, Ashbringer, Peerless, and DZT-159 Dragon's Soul.

## Verification

- 1299/1299 indexed vehicle identity regression
- 1376/1376 packed XML dataset round trips
- all existing advanced/shell/firing-mode/burst/runtime safety suites
- 18/18 known opaque public-name identity cases expose advanced controls
