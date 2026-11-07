// 두 화면(뱃지 모음 · 상태)이 같이 쓰는 머리와 위 막대. 한 사이트처럼 오가게 모양을 맞춘다.
// 정적 화면(src/index.html)은 빌드(scripts/vercel-public.mjs)가 자리표시를 이걸로 바꾸고,
// /status(api/status.js)는 직접 쓴다.
import { escapeHTML as esc } from './lib.mjs';

const TABS = [
    ['home', '/', '뱃지 모음'],
    ['status', '/status', '상태'],
];

// 밝은·어두운 모드. 화면이 그려지기 전에 정하고, 고른 적이 없으면 기기 설정을 따른다.
const THEME = `(() => {
    const root = document.documentElement;
    let theme = null;
    try { theme = localStorage.getItem('badges-theme'); } catch {}
    if (theme !== 'dark' && theme !== 'light') theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    const apply = () => {
        root.dataset.theme = theme;
        document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#0f131b' : '#f2f5fa';
    };
    apply();
    document.addEventListener('click', e => {
        if (!e.target.closest('#theme-btn')) return;
        theme = theme === 'dark' ? 'light' : 'dark';
        try { localStorage.setItem('badges-theme', theme); } catch {}
        apply();
    });
})();`;

export const head = title => `<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)}</title>
<meta name="theme-color" content="#f2f5fa">
<script>${THEME}</script>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@400;600;700&display=swap">
<link rel="stylesheet" href="/site.css">`;

export const topbar = active => `<header class="top"><nav class="top-in" aria-label="메뉴">
  <a class="brand" href="/"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 5 2.5 9.6 12 14.2l9.5-4.6z"/><path d="M6.6 13v3.4c1.5 1.4 3.3 2.1 5.4 2.1s3.9-.7 5.4-2.1V13L12 15.7z"/><path d="M20.1 10.8v4.7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></span>뱃지</a>
  <div class="tabs">${TABS.map(([key, href, label]) => `<a class="tab${key === active ? ' on' : ''}" href="${href}"${key === active ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</div>
  <button class="theme-btn" id="theme-btn" type="button" aria-label="밝은 모드와 어두운 모드 바꾸기">
    <svg class="icon-sun" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5"/></svg>
    <svg class="icon-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 119.5 4a6.5 6.5 0 0010.5 10.5z"/></svg>
  </button>
</nav></header>`;
