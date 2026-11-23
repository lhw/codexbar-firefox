#!/bin/sh
# Build a clean extension zip into dist/.
#
# web-ext's --ignore-files leaves empty directories behind for ignored trees, so
# stage only the files that belong in the package first.
set -eu
cd "$(dirname "$0")"

rm -rf build dist
mkdir -p build/codexbar-web

rsync -a \
  --exclude '.git' \
  --exclude '.github' \
  --exclude '.env' \
  --exclude '.env.*' \
  --exclude 'node_modules' \
  --exclude 'research' \
  --exclude 'test' \
  --exclude 'build' \
  --exclude 'dist' \
  --exclude 'docs' \
  --exclude 'README.md' \
  --exclude 'AGENTS.md' \
  --exclude 'LICENSE.md' \
  --exclude 'NOTICE.md' \
  --exclude 'PRIVACY.md' \
  --exclude 'package.json' \
  --exclude 'package-lock.json' \
  --exclude 'build.sh' \
  --exclude 'lint.sh' \
  --exclude '.gitignore' \
  ./ build/codexbar-web/

npx web-ext build --source-dir build/codexbar-web --artifacts-dir dist --overwrite-dest
