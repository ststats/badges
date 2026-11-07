#!/usr/bin/env bash
# 캄몬라이더 한 회차(오라클 서버의 badges-rider.timer가 매 10분의 2분(:02, :12 …)에 띄운다. 배포는 rider-server.yml).
# staruniv 저장소의 캄몬라이더 파일로 녹화(scripts/rider-race.mjs)하고, 다음 10분 정각(latest.json의 publish_at)에 올린다.
# 파일은 30초 전에 rider-race-next로 미리 올려 두고, 정각에는 API로 rider-race 브랜치가 가리키는 커밋만 바꾼다.
# 브랜치에는 latest.webp·latest.json 한 벌만 덮어 올린다(기록을 쌓지 않는다). 주소는 /rider/latest.webp(middleware.js).
# 환경 변수: GITHUB_TOKEN(badges Contents 쓰기 토큰, 비밀값 RIDER_PUSH_TOKEN)
set -euo pipefail
: "${GITHUB_TOKEN:?}"
repo=ststats/badges
api="https://api.github.com/repos/${repo}"
app=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"

fetch() {
    curl -fsS --retry 2 --create-dirs -o "staruniv/$1" "https://raw.githubusercontent.com/ststats/staruniv/main/$1"
}
page=templates/standalone/calmmon-rider.html
fetch "$page"
# 페이지가 쓰는 js·css(supabase-config.js는 사이트 빌드가 만들어 저장소에 없고, rider-race.mjs가 대신 넣는다)
for f in $(grep -oE '(src|href)="[A-Za-z0-9_-]+\.(js|css)"' "staruniv/$page" | cut -d'"' -f2 | grep -v '^supabase-config\.js$'); do
    fetch "templates/assets/$f"
done
# 지난 회차가 예고한 다음 경기 후보(없으면 새로 뽑는다)
curl -fsS -H "Authorization: Bearer ${GITHUB_TOKEN}" -H 'Accept: application/vnd.github.raw' \
    "${api}/contents/latest.json?ref=rider-race" -o prev.json || echo '{}' > prev.json
STARUNIV_DIR="$work/staruniv" node "$app/scripts/rider-race.mjs" out prev.json

cd out
printf '{ "git": { "deploymentEnabled": false } }\n' > vercel.json
printf '캄몬라이더 최신 경기. 10분마다 덮어씁니다(badges scripts/rider-serve.sh).\n' > README.md
git init -q -b rider-race
git add .
git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' commit -qm 'Latest race'
remote="https://x-access-token:${GITHUB_TOKEN}@github.com/${repo}.git"
# 정각 ms 전까지 기다린다(이미 지났으면 바로)
until_before() {
    local wait
    wait=$(node -p "Math.max(0, (Date.parse(require('./latest.json').publish_at) - $1 - Date.now()) / 1000).toFixed(3)")
    echo "정각 $(($1 / 1000))초 전까지 ${wait}초 기다림"
    sleep "$wait"
}
# GitHub가 가끔 Internal Server Error로 받지 않아 2초 뒤 두 번까지 다시 올린다
push() {
    for i in 1 2 3; do
        git push -qf "$remote" "$1" && return 0
        [ "$i" = 3 ] || { echo "올리기 실패, 다시 올림(${i})"; sleep 2; }
    done
    return 1
}
# 19MB 업로드(평소 3초)가 정각을 넘기지 않게 정각 30초 전에 rider-race-next에 미리 올린다.
# 미리 올린 파일도 공개 저장소라 더 일찍 올리면 결과가 그만큼 먼저 보인다
until_before 30000
push rider-race:rider-race-next
echo "미리 올림 끝 $(date -u +%T.%N | cut -c1-12)"
# git push는 보낼 파일이 없어도 가끔 20초 넘게 걸려, 정각에는 API로 rider-race가 그 커밋을 가리키게만 바꾼다
sha=$(git rev-parse HEAD)
until_before 1000
for i in 1 2 3; do
    curl -fsS -X PATCH -H "Authorization: Bearer ${GITHUB_TOKEN}" -H 'Accept: application/vnd.github+json' \
        "${api}/git/refs/heads/rider-race" -d "{\"sha\":\"${sha}\",\"force\":true}" > /dev/null && break
    [ "$i" = 3 ] && exit 1
    echo "공개 실패, 다시 시도(${i})"
    sleep 1
done
echo "공개 $(date -u +%T.%N | cut -c1-12)"
