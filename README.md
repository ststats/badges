# 뱃지 모음(멤버별 일정·캄몬스타즈)

커뮤니티 글에 이미지로 넣는 뱃지입니다. 방송 썸네일처럼 **볼 때마다 지금 내용으로 바뀌고**(최대 1분 지연)
클릭 링크가 있는 뱃지는 해당 방송국으로 이동합니다. 모든 뱃지가 같은 디자인(스타유니브와 같은 색·글꼴, 옅은 판 위 흰 카드)과 같은 주소 규칙
`/<대상>/<뱃지>.png`을 씁니다.

| 대상 | 뱃지 | 이미지 | 누르면 |
|---|---|---|---|
| 멤버 선택 | 주간 일정(월~일) | `/member/<SOOP ID>/schedule.png` | 선택한 멤버 방송국 |
| 캄몬스타즈 | 오늘의 일정(일정 + 휴방 멤버) | `/staruniv/today.png` | (링크 없음) |
| 캄몬스타즈 | 이번 달 달력(일~토) | `/staruniv/calendar.png` | (링크 없음) |
| 아무 방송국 | 공지 고정(그 글 하나, 새 글이 와도 그대로) | `/soop/<SOOP ID>/notice/<글 번호>.png` | 그 글 |
| 아무 방송국 | 최근 공지(주인이 쓴 가장 최근 글 하나) | `/soop/<SOOP ID>/notice.png` | 그 글(`/soop/<SOOP ID>/notice`가 지금 최신 글로 보냄) |

붙여 넣을 코드는 Vercel 주소 첫 화면(**뱃지 모음**)에서 `코드 복사`로 받습니다. `이미지 저장`은 지금 그림을 파일로
받습니다(저장한 파일은 더 바뀌지 않음). 예:

```html
<a href="https://www.sooplive.co.kr/station/<SOOP ID>"><img src="https://<vercel 주소>/member/<SOOP ID>/schedule.png" alt="<멤버> 주간 일정"></a>
```

## 구조

- **뱃지 PNG는 가로 900px, 공지만 1600px**이고, 기존 배치를 비례 확대합니다. 공지가 4MB를 넘으면 900px까지 줄입니다.
- **일정의 단일 원천**: 스타유니브 Supabase 공개 함수 `api_schedule`·`api_site_members`·`api_holidays`를 조회합니다. 일정 사본은 저장하지 않습니다.
- **멤버별 일정**: 첫 화면에서 멤버를 선택하면 `/member/<SOOP ID>/schedule.png` 주소와 복사 코드가 바뀝니다. 개인 주체 또는 등록 참가자 ID가 일치하는 일정과 해당 멤버 휴방만 표시합니다. 이름은 등록 ID로 매핑하고 역할은 표시하지 않습니다.
- **최근 공지**: 방송국 게시판(일반 글 + 고정 공지)에서 주인이 쓴 글 중 가장 최근 하나를 SOOP 글 모양 그대로(문단 정렬·빈 줄·글자 크기·굵게, 사진은 글에 나온 자리에 자르지 않고. 글 3,000자·사진 10장까지).
  저장된 SOOP 쿠키로 읽어 즐겨찾기 전용 글도 넣습니다(쿠키 계정이 즐겨찾기한 방송국만, 그림은 누구나 보므로 내용이 공개됨. 쿠키가 없거나 만료되면 공개 글만, `src/notice.mjs`). 첫 화면에서 SOOP ID를 바꿔 고르고(`?notice=<ID>`,
  기본 쥬쥬쥬세요 `jujuing`), 코드는 기본으로 지금 최신 글 번호로 고정한 주소를 줍니다(커뮤니티에 붙인 그림이 새 글이 와도 안 바뀜).
  '늘 최신 글'을 고르면 바뀌는 주소를 주고, 그 링크는 늘 그때 최신 글로 갑니다(`api/notice.js`).
- **공지 사진 작은 그림**: `/thumb/NORMAL_BBS/<…>.png`은 SOOP 게시판 사진을 240px WebP로 줄여 준다. 스타유니브 공지 카드가 쓴다(`api/thumb.js`).
- **이전 주소**: `/edit`·`/edit/`는 스타유니브 일정 페이지로 이동합니다.
- **저장소**: `badge_files`에 암호화 쿠키만 저장합니다(`supabase/badges.sql`, `src/store.mjs`).
- **확인**: `npm test`, 배포 뒤 `node scripts/verify-schedule.mjs <주소>`(멤버 목록·일정 뱃지·첫 화면 멤버 선택).
- **화면**: 뱃지 모음(`/`)과 상태(`/status`: 쿠키 상태·바꾸기)는 스타유니브와 같은 디자인(밝은·어두운 모드)을 사용합니다.

### Supabase(처음 한 번)

스타유니브 Supabase SQL 편집기에서 `supabase/badges.sql`을 실행하고, 맨 아래 주석처럼 쓰기 비밀값을 만듭니다:
`select vault.create_secret('<긴 아무 문자열>', 'badge_write_secret');` → 같은 값을 Vercel `BADGE_WRITE_SECRET`에.

### Vercel 환경 변수

| 이름 | 내용 |
|---|---|
| `EDIT_PASSWORD` | 상태 화면 편집 비밀번호(쿠키 변경, 4자 이상) |
| `BADGE_WRITE_SECRET` | Supabase Vault `badge_write_secret`과 같은 값(저장 권한) |
| `COOKIE_KEY` | 쿠키 암호화 열쇠(16자 이상, 바꾸면 상태 화면에서 쿠키를 다시 저장) |

### Vercel 연결(처음 한 번)

1. vercel.com → **Add New… → Project** → Import Git Repository에서 `ststats/badges`
   (안 보이면 *Adjust GitHub App Permissions*에서 이 저장소를 허용)
2. Framework Preset **Other**, 나머지는 그대로(`vercel.json`이 정함) → **Deploy**
3. 주소를 바꾸려면 Project Settings → Domains(예: `staruniv-badges.vercel.app`)
4. 그 주소 첫 화면의 코드를 커뮤니티 글에 붙여 넣기

## 멤버 공지용 SOOP 쿠키

스타유니브 멤버 공지(ststat `member-notices`가 `/api/shared-notices`로 받아 감)는 SOOP 로그인 쿠키가 있으면 즐겨찾기 전용 글까지, 없거나 만료되면 공개 글만 확인합니다
(즐겨찾기 전용 글은 그 멤버를 즐겨찾기한 계정의 쿠키여야 보입니다). 일정 뱃지는 쿠키나 게시판 본문을 사용하지 않고,
최근 공지 뱃지도 같은 쿠키로 읽습니다.

- **쿠키 넣기·바꾸기:** 상태 화면(`/status`)의 **SOOP 쿠키 바꾸기**에 붙여 넣고 저장(편집 비밀번호 필요). 서버가 SOOP에서 먹히는지
  먼저 보고, `COOKIE_KEY`로 암호화해 저장합니다(암호문만 저장, 바로 적용).
  쿠키 얻기: PC 크롬에서 로그인한 채로 아무 멤버의 방송국 게시판 → F12 → Network → 새로고침 → `board` 요청 → Request Headers의 **cookie** 값 전체.
- 쿠키 상태는 상태 화면에서 확인합니다(지금 멤버 게시판 하나를 그 쿠키로 읽어 봅니다).
- 쿠키가 새어 나갔다 싶으면 SOOP에서 로그아웃하면 무효가 됩니다.

## 일정 관리

스타유니브 관리자 일정에서만 수정합니다. 등록 참가자 SOOP ID와 개인 주체를 기준으로 멤버별 뱃지에 반영됩니다.

## 캄몬스타즈 일정

로고는 스타유니브 관리자 '팀 로고'에 올린 캄몬스타즈 로고를 이름으로 찾아 씁니다(바꾸면 10분 안에 반영).
달력 일정 색은 사이트 달력과 같은 색 이름을 씁니다. 오늘의 일정은 사이트처럼 휴방 멤버를
사진·이름으로(없으면 '없음'), 달력은 칸마다 일정 6개까지(넘치면 `+N`), 공휴일은 빨간 날짜.
여러 날 일정은 사이트 달력처럼 걸친 날을 잇는 막대로 그리고, 겹치면 줄을 나눠 칸마다 같은 높이에 둡니다.

## 설정

- 이름·버튼 글자: `config.json` (`staruniv.name`은 팀 로고를 찾는 이름이기도 합니다)
- 글꼴은 IBM Plex Sans KR이고, 여기에 없는 글자(가나·일부 기호)만 Pretendard로 그립니다.

## 오라클 서버

캄몬라이더 서버 설치(`rider-server.yml`)는 오라클 클라우드 무료 서버(오사카, Ubuntu 24.04 ARM64)에 등록한 self-hosted 러너
(라벨 `oracle`, 2개)에서 돕니다. 테스트는 GitHub 서버에서 돕니다.
캄몬라이더는 워크플로 없이 같은 서버의 systemd 타이머(`systemd/badges-rider.*`)가 매 10분의 2분에 녹화하고 다음 정각에
`rider-race` 브랜치로 올립니다(`scripts/rider-serve.sh`, 비밀값 `RIDER_PUSH_TOKEN`: badges Contents 쓰기 토큰).
main에 올리면 `rider-server.yml`이 서버(`/opt/badges-rider`)에 다시 설치합니다. 멈추려면 서버에서 `sudo systemctl disable --now badges-rider.timer`.
서버를 새로 만들면 러너 둘을 등록하고 한 번 설치합니다.

```sh
sudo apt-get update && sudo apt-get install -y fonts-noto-cjk ffmpeg   # 한글 폰트, 움짤 WebP 인코더(libwebp_anim)
npx playwright install-deps chromium                                    # 저장소 폴더에서(브라우저 시스템 라이브러리)
```

공개 저장소라 외부 기여자의 PR 워크플로는 승인 후에만 돕니다(Settings → Actions → General).

## 로컬에서

```sh
npm ci
npm test
EDIT_PASSWORD=… BADGE_WRITE_SECRET=… COOKIE_KEY=… npm run dev   # http://localhost:3000 (vercel.json 경로를 흉내 낸 서버)
```
