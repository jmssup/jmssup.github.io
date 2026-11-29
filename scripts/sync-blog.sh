#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

root=$PWD
local_only=false
if [[ ${1:-} == --local ]]; then
  local_only=true
  shift
fi
if [[ $# -gt 1 || ${1:-} == -* ]]; then
  echo 'Usage: npm run sync:blog -- [--local] [vault-directory]' >&2
  exit 1
fi
vault=$(cd "${1:-$HOME/Vault/Knowledge}" && pwd)
if $local_only; then
  exec node scripts/export-blog.mjs "$vault"
fi

git fetch --no-tags origin +refs/heads/main:refs/remotes/origin/main
base=$(git rev-parse refs/remotes/origin/main)
if ! git show "$base:scripts/export-blog.mjs" | cmp -s "$root/scripts/export-blog.mjs" -; then
  echo 'GitHub main에 같은 버전의 Obsidian 동기화 코드가 있어야 합니다.' >&2
  exit 1
fi

temporary=$(mktemp -d "${TMPDIR:-/tmp}/obsidian-blog.XXXXXX")
checkout="$temporary/checkout"
cleanup() {
  if [[ -e "$checkout/.git" ]]; then git worktree remove --force "$checkout"; fi
  rmdir "$temporary"
}
trap cleanup EXIT
git worktree add --quiet --detach "$checkout" "$base"
(
  cd "$checkout"
  node "$root/scripts/export-blog.mjs" "$vault"
  git add -A -- src
  if git diff --cached --quiet; then
    echo '이미 동기화되어 있습니다.'
    exit 0
  fi
  git commit -m 'Sync blog from Obsidian'
  git push origin HEAD:refs/heads/main
  echo 'GitHub에 반영했습니다. Pages 배포는 GitHub Actions에서 진행됩니다.'
)
