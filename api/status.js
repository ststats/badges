// /status: SOOP 쿠키 상태·바꾸기(저장은 /api/save, 편집 비밀번호)
import { escapeHTML } from '../src/lib.mjs';
import { cookieStatus } from '../src/live.mjs';
import { head, topbar } from '../src/shell.mjs';

const FIX = '아래 "SOOP 쿠키 바꾸기"에서 새 쿠키를 넣으세요.';
const COOKIE = {
    none: ['', '쿠키 없음', '쿠키가 없어 공개 글만 확인합니다. 즐겨찾기 전용 글까지 보려면 아래에서 쿠키를 넣으세요.'],
    ok: ['ok', '쿠키 정상', 'SOOP이 저장된 쿠키를 받아 줍니다. 즐겨찾기 전용 글까지 확인합니다.'],
    error: [
        'warn',
        '쿠키 확인 필요',
        e =>
            `SOOP이 쿠키를 받지 않았습니다(${e}). 만료됐거나 잘못 복사된 것 같습니다. 그동안은 공개 글만 확인합니다. ${FIX}`,
    ],
    unknown: ['', '확인 못 함', e => `쿠키 상태를 확인하지 못했습니다(${e}).`],
};

export default async function handler(req, res) {
    const cookie = await cookieStatus().catch(e => ({ state: 'unknown', error: e.message }));
    const [pillClass, pillText, message] = COOKIE[cookie.state] || COOKIE.unknown;
    const text = typeof message === 'function' ? message(escapeHTML(cookie.error || '')) : message;
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.end(`<!doctype html><html lang="ko"><head>${head('뱃지 상태')}
<style>.st { padding: 18px 20px; margin-top: 18px; line-height: 1.7; color: var(--body); }
.st .pill { margin-bottom: 8px; }
h2 { font-size: 16px; margin: 28px 0 0; }
.box { padding: 18px 20px; margin-top: 18px; }
.box .hint { margin: 0 0 8px; }
.box ol { padding-left: 18px; margin: 0 0 8px; color: var(--body); font-size: 14px; line-height: 1.8; }
.box textarea, .box input[type=password] { width: 100%; border: 1px solid var(--line); border-radius: 10px; padding: 9px 10px; margin: 6px 0; background: #fff; font: inherit; }
.box textarea { min-height: 84px; font: 12px ui-monospace, monospace; resize: vertical; }
.box textarea:focus, .box input:focus { outline: 2px solid #c7d2fe; border-color: transparent; }
.row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 6px; }
.box .row input { flex: 1; min-width: 180px; margin: 0; }
.msg { font-size: 13px; margin: 8px 0 0; } .msg.err { color: var(--red); } .msg.ok { color: var(--green); }</style></head><body>
${topbar('status')}
<main class="wrap">
<h1 class="page-title">상태</h1>
<p class="lead">멤버 공지를 읽을 때 쓰는 SOOP 쿠키를 확인하고 바꿉니다.</p>
<div class="card st"><span class="pill ${pillClass}">${pillText}</span><div>${text}</div></div>

<h2 id="change">SOOP 쿠키 바꾸기</h2>
<section class="card box">
  <ol>
    <li>PC 크롬에서 SOOP에 로그인한 채로 아무 멤버의 방송국 게시판 열기</li>
    <li>F12 → Network → 새로고침 → 이름에 <b>board</b>가 들어간 요청 → Headers → Request Headers의 <b>cookie</b> 값 전체 복사</li>
    <li>아래에 붙여 넣고 저장</li>
  </ol>
  <p class="hint">저장하면 서버가 SOOP에서 먹히는지 먼저 확인하고 암호화해서 저장해요(암호문만 저장). 바로 적용돼요.</p>
  <textarea id="cookie" placeholder="AbroadChk=OK; …" autocomplete="off" spellcheck="false"></textarea>
  <div class="row">
    <input id="pw-cookie" type="password" placeholder="편집 비밀번호" autocomplete="current-password">
    <button class="btn primary" id="save-cookie" type="button">쿠키 저장</button>
  </div>
  <div class="msg" id="msg-cookie"></div>
</section>
</main>
<script>
// 편집 비밀번호는 이 브라우저에 기억한다
const PW_KEY = 'badges-edit-password';
const $ = id => document.getElementById(id);
try { $('pw-cookie').value = localStorage.getItem(PW_KEY) || ''; } catch {}
const msg = (key, text, cls = '') => { $('msg-' + key).textContent = text; $('msg-' + key).className = 'msg ' + cls; };
async function save(key, body) {
    const password = $('pw-' + key).value;
    if (!password) return msg(key, '편집 비밀번호를 넣어 주세요.', 'err');
    $('save-' + key).disabled = true;
    msg(key, '저장하는 중…');
    try {
        const res = await fetch('/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password, ...body }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || '서버 ' + res.status);
        try { localStorage.setItem(PW_KEY, password); } catch {}
        msg(key, '저장했어요. 곧 새로고침해서 상태를 다시 보여 드려요.', 'ok');
        setTimeout(() => location.reload(), 1200);
    } catch (e) {
        msg(key, '저장하지 못했어요: ' + e.message, 'err');
    } finally {
        $('save-' + key).disabled = false;
    }
}
$('save-cookie').addEventListener('click', () => {
    const cookie = $('cookie').value.trim();
    if (!cookie) return msg('cookie', '쿠키를 붙여 넣어 주세요.', 'err');
    save('cookie', { file: 'cookie', cookie });
});
</script>
</body></html>`);
}
