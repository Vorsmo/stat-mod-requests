# Advanced XML profile-metadata fix

Root cause fixed in this build:

- The tank selector already had reliable directory metadata (nation/tier/class).
- `/api/tanks/[slug]` independently scraped the human-readable tanks.gg profile.
- Some tanks.gg profile layouts do not match the metadata regex, producing an empty nation/type.
- XML features were scanned on the server BEFORE the client merged the selector metadata back in.
- Result: the UI could visibly show `uk • medium` while XML scanning received no nation and returned `No built-in XML nation pack for this nation.`

Fixes:

1. The client now sends the selected directory name/nation/tier/class/category to `/api/tanks/[slug]`.
2. The route enriches fresh AND cached tanks.gg profiles before XML scanning.
3. The built-in resolver can resolve a vehicle globally by exact identity when nation metadata is missing.
4. Once the vehicle XML is resolved, its canonical WoT nation becomes authoritative for all component lookups.
5. Centurion AX and 40TP are regression-tested with deliberately blank nation metadata.
6. Root HTML suppresses extension-injected hydration attribute noise (`data-dme-*`).
7. CSS `align-items:start` was replaced with `flex-start` to remove the Autoprefixer warning.

Verification in this package:

- 1299/1299 indexed vehicle resolver test
- 1376/1376 packed XML round trips
- Advanced shell/sound/firing-mode tests
- Centurion AX sound -> uk/components/guns.xml
- 40TP sound -> poland/components/guns.xml
- BZ-79 sound -> china/components/guns.xml
- Missing-nation Centurion AX -> United Kingdom -> advanced controls READY
- Missing-nation 40TP -> Poland -> advanced controls READY
- Mixed-batch component filename regression test
