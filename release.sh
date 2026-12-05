#!/bin/bash
# Build the release downloads: GeoSmart-macOS.zip and GeoSmart-Windows.zip,
# plus SHA256SUMS and release.json (version, sha256 and size of each zip).
# Each zip holds everything needed: the runtime files of the dependencies
# (patcher/patch.js decides which), no Node or npm on the user's side.
#
#   ./release.sh                 build into dist/ (runs npm ci in vendor/ first)
#   OUT=/some/dir ./release.sh   build into another folder
#   NO_NPM_CI=1 ./release.sh     use vendor/node_modules as it is (still checked against the lockfile)
#   GS_VERSION=x.y.z ./release.sh  test builds only: write another version into the zips
#   ./release.sh sums            only write SHA256SUMS and release.json for the zips already in OUT
#   ./release.sh pin             after the GitHub release exists: check that GitHub's copies match
#                                release.json, then write site/scripts/release.json for the site
set -euo pipefail
cd "$(dirname "$0")"
VERSION="${GS_VERSION:-$(node -p "require('./vendor/package.json').version")}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$ ]] || { echo "Bad version: $VERSION"; exit 1; }
OUT="${OUT:-dist}"
mkdir -p "$OUT"; OUT="$(cd "$OUT" && pwd)"
REPO=Louistuis/geosmart
ZIPS=(GeoSmart-macOS.zip GeoSmart-Windows.zip)

# SHA256SUMS and release.json for the zips in $OUT.
write_sums() {
  (cd "$OUT" && shasum -a 256 "${ZIPS[@]}" > SHA256SUMS)
  node - "$OUT" "$VERSION" "${ZIPS[@]}" <<'EOF'
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const [out, version, ...zips] = process.argv.slice(2);
const files = {};
for (const z of zips) {
  const buf = fs.readFileSync(path.join(out, z));
  files[z] = { sha256: crypto.createHash('sha256').update(buf).digest('hex'), bytes: buf.length };
}
fs.writeFileSync(path.join(out, 'release.json'), JSON.stringify({ version, tag: 'v' + version, files }, null, 2) + '\n');
EOF
}

# Only the sums, for zips that are already in $OUT (for example to pin an older release).
if [ "${1:-}" = sums ]; then write_sums; cat "$OUT/release.json"; exit 0; fi

if [ "${1:-}" = pin ]; then
  [ -f "$OUT/release.json" ] || { echo "No $OUT/release.json. Run ./release.sh first."; exit 1; }
  [ "$(node -p "require('$OUT/release.json').version")" = "$VERSION" ] || { echo "$OUT/release.json is not version $VERSION."; exit 1; }
  # GitHub reports a sha256 digest for every asset it stores. The site may only
  # pin a release whose public files are exactly the ones built here.
  TAG=$(node -p "require('$OUT/release.json').tag")
  gh release view "$TAG" --repo "$REPO" --json tagName,isDraft,assets > "$OUT/github.json"
  node - "$OUT/release.json" "$OUT/github.json" site/scripts/release.json <<'EOF'
const fs = require('fs');
const [local, remote, dest] = process.argv.slice(2);
const want = JSON.parse(fs.readFileSync(local, 'utf8'));
const gh = JSON.parse(fs.readFileSync(remote, 'utf8'));
const bad = [];
if (gh.tagName !== want.tag) bad.push(`tag ${gh.tagName} is not ${want.tag}`);
if (gh.isDraft) bad.push('the release is still a draft, so its files cannot be downloaded');
for (const [name, f] of Object.entries(want.files)) {
  const a = gh.assets.find((x) => x.name === name);
  if (!a) { bad.push(`${name} is not attached to the release`); continue; }
  if (a.digest !== 'sha256:' + f.sha256) bad.push(`${name}: GitHub has ${a.digest}, built ${f.sha256}`);
  if (a.size !== f.bytes) bad.push(`${name}: GitHub has ${a.size} bytes, built ${f.bytes}`);
}
if (bad.length) { console.error('Not pinned:\n  ' + bad.join('\n  ')); process.exit(1); }
fs.writeFileSync(dest, JSON.stringify(want, null, 2) + '\n');
console.log(`Pinned ${want.tag} in ${dest}. Commit it, then deploy the site: cd site && npx wrangler@4 deploy`);
EOF
  rm -f "$OUT/github.json"
  exit 0
fi

[ -n "${NO_NPM_CI:-}" ] || (cd vendor && npm ci --omit=dev --silent)
# What ships must be exactly what the lockfile says.
node -e '
const fs = require("fs");
const lock = require("./vendor/package-lock.json").packages, bad = [];
for (const [k, v] of Object.entries(lock)) {
  if (!k || v.dev) continue;
  let got = "missing"; try { got = JSON.parse(fs.readFileSync("vendor/" + k + "/package.json", "utf8")).version; } catch (e) {}
  if (got !== v.version) bad.push(k + ": " + got + ", lockfile " + v.version);
}
if (bad.length) { console.error("vendor/node_modules does not match the lockfile:\n  " + bad.join("\n  ")); process.exit(1); }'

rm -rf "$OUT/stage" "$OUT/SHA256SUMS" "$OUT/release.json"
for z in "${ZIPS[@]}"; do rm -f "$OUT/$z"; done
mkdir -p "$OUT/stage"

stage() { # $1 = folder; called directly so set -e stops on any failure (bash 3.2 has no inherit_errexit)
  local d="$OUT/stage/$1/GeoSmart"
  mkdir -p "$d/vendor"
  cp -R patcher src LICENSE README.md "$d/"
  cp vendor/package.json vendor/package-lock.json "$d/vendor/"
  node patcher/patch.js vendor vendor/node_modules "$d/vendor/node_modules"
  echo "$VERSION" > "$d/VERSION"
  find "$d" -name .DS_Store -delete
}

stage mac; M="$OUT/stage/mac/GeoSmart"
cp patch.sh "$M/"
cat > "$M/Install GeoSmart.command" <<'EOF'
#!/bin/bash
# Double-click (or right-click > Open the first time). Asks for your Mac password.
cd "$(dirname "$0")" && sudo ./patch.sh; echo; read -n 1 -s -r -p "Press any key to close."
EOF
cat > "$M/Uninstall GeoSmart.command" <<'EOF'
#!/bin/bash
cd "$(dirname "$0")" && sudo ./patch.sh --restore; echo; read -n 1 -s -r -p "Press any key to close."
EOF
chmod +x "$M/patch.sh" "$M"/*.command
(cd "$OUT/stage/mac" && ditto -c -k --keepParent GeoSmart "$OUT/GeoSmart-macOS.zip")

stage win; W="$OUT/stage/win/GeoSmart"
cp patch.ps1 "Install GeoSmart.cmd" "Uninstall GeoSmart.cmd" "$W/"
# cmd.exe needs CRLF; a checkout with other settings must not change that.
perl -pi -e 's/\r?\n/\r\n/' "$W"/*.cmd "$W"/*.ps1
(cd "$OUT/stage/win" && zip -qr -X "$OUT/GeoSmart-Windows.zip" GeoSmart)

rm -rf "$OUT/stage"
write_sums
ls -l "$OUT"
cat "$OUT/SHA256SUMS"
cat <<EOF
version $VERSION
Next:
  gh release create v$VERSION --repo $REPO "$OUT/GeoSmart-macOS.zip" "$OUT/GeoSmart-Windows.zip" "$OUT/SHA256SUMS"
  OUT="$OUT" ./release.sh pin      (then commit site/scripts/release.json and deploy the site)
EOF
