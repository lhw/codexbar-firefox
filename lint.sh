#!/bin/sh
# Lint exactly what ships: build the zip, then run Mozilla's addons-linter on it.
#
# Passing an explicit path matters: with a literal dist/*.zip that does not
# exist, addons-linter falls back to scanning the whole working directory with
# ESLint, which then fails on a missing eslint config and looks like a lint bug.
#
# addons-linter 10.14 occasionally fails to load its bundled ESLint config
# (WebDriver-free, same artifact, passes immediately afterwards). One retry keeps
# `npm run lint` dependable without hiding a real finding: a genuine error fails
# both attempts and is printed.
set -eu
cd "$(dirname "$0")"

sh build.sh >/dev/null
zip=$(ls -1 dist/*.zip 2>/dev/null | head -n 1)
[ -n "$zip" ] || {
  echo "build produced no zip in dist/" >&2
  exit 1
}

log=$(mktemp "${TMPDIR:-/tmp}/codexbar-lint.XXXXXX")
trap 'rm -f "$log"' EXIT

if ./node_modules/.bin/addons-linter "$zip" >"$log" 2>&1; then
  cat "$log"
  exit 0
fi

echo "addons-linter failed once; retrying (known ESLint-config flake)…" >&2
if ./node_modules/.bin/addons-linter "$zip"; then
  exit 0
fi

cat "$log" >&2
exit 1
