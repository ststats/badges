// 방송국 최근 공지 뱃지: 게시판에서 방송국 주인이 쓴 글(고정 공지 포함) 중 가장 최근 하나.
// 저장된 SOOP 로그인 쿠키로 읽어 즐겨찾기 전용 글도 넣는다(그 계정이 즐겨찾기한 방송국만, 그림은 누구나 보므로 내용이 공개된다).
// 쿠키가 없거나 SOOP이 거절하면 쿠키 없이 공개 글만 읽는다.
import { keepFresh } from './cache.mjs';
import { recentOwnPosts, validSoopId } from './lib.mjs';
import { currentCookie } from './live.mjs';
import { SOOP_HOSTS, decodeEntities as decode, readBoard } from './soop-board.mjs';

export const stationBoardUrl = soopId => `https://www.sooplive.co.kr/station/${encodeURIComponent(soopId)}/board`;
export const stationPostUrl = (soopId, titleNo) =>
    `https://www.sooplive.co.kr/station/${encodeURIComponent(soopId)}/post/${encodeURIComponent(titleNo)}`;

// 글 전체를 그리되 너무 긴 글은 이만큼에서 끊는다(그림이 끝없이 길어지지 않게)
const NOTICE_TEXT_MAX = 3000;
const NOTICE_PHOTOS_MAX = 10;

// SOOP 편집기와 같은 구분. 기본·구독 이모티콘은 글자 사이에 작게('inline'), OGQ 스티커는 크게 나온다.
// 표시(data-emoji·class) 없이 저장된 글도 있어 그림 주소도 본다
const emojiKind = (tag, url) => {
    const cls = attrOf(tag, 'class');
    if (/\bogq_item\b/.test(cls) || /\/sticker\//.test(url)) return 'sticker';
    if (/\bemtn\b/.test(cls) || /\/(?:images\/chat\/emoticon|signature_emoticon)\//.test(url)) return 'inline';
    return attrOf(tag, 'data-emoji') === 'true' ? 'sticker' : null;
};

// ----- 본문 HTML → SOOP에서 보이는 모양 그대로의 블록 -----
// 문단 { align, runs: [{ text, size?, bold?, italic?, underline?, strike?, link? } | { emoji, inline? }] } (runs가 비면 빈 줄),
// 사진 { photo, width?, align }, 영상 { video: true }. 글 색·배경색은 SOOP 화면 테마용이라 따르지 않는다.
const attrOf = (tag, name) => {
    const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag);
    return m ? decode(m[2] ?? m[3]) : '';
};
const styleOf = (tag, prop) => {
    const m = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, 'i').exec(attrOf(tag, 'style'));
    return m ? m[1].trim() : '';
};
const alignOf = tag => {
    const a = (attrOf(tag, 'data-align') || styleOf(tag, 'text-align')).toLowerCase();
    return a === 'center' || a === 'right' ? a : a === 'end' ? 'right' : 'left';
};
const photoUrl = src => {
    const url = String(src ?? '').replace(/^\/\//, 'https://');
    return /^https:\/\//.test(url) ? url : null;
};
const INLINE = {
    b: { bold: true },
    strong: { bold: true },
    i: { italic: true },
    em: { italic: true },
    u: { underline: true },
    s: { strike: true },
    strike: { strike: true },
    del: { strike: true },
    a: { link: true },
};
function inlineStyle(name, tag) {
    const style = { ...INLINE[name] };
    const size = /^(\d+(?:\.\d+)?)px$/.exec(styleOf(tag, 'font-size'));
    if (size) style.size = Number(size[1]);
    const weight = styleOf(tag, 'font-weight');
    if (weight === 'bold' || Number(weight) >= 600) style.bold = true;
    if (styleOf(tag, 'font-style') === 'italic') style.italic = true;
    const deco = styleOf(tag, 'text-decoration');
    if (/underline/.test(deco)) style.underline = true;
    if (/line-through/.test(deco)) style.strike = true;
    return style;
}

export function parseBody(html) {
    const blocks = [];
    const stack = []; // 열린 인라인 태그: { name, style }
    let para = null;
    let figure = null; // 열린 <figure>의 폭·정렬
    const current = () => Object.assign({}, ...stack.map(s => s.style));
    const open = (align = 'left') => (para ||= { align, runs: [] });
    const close = () => {
        if (!para) return;
        const runs = para.runs;
        // 문단 앞뒤 공백은 화면에 안 보인다
        if (runs[0]?.text) runs[0].text = runs[0].text.replace(/^\s+/, '');
        const last = runs.at(-1);
        if (last?.text) last.text = last.text.replace(/\s+$/, '');
        para.runs = runs.filter(r => r.emoji || r.text);
        blocks.push(para);
        para = null;
    };
    for (const [tok] of String(html).matchAll(/<!--[\s\S]*?-->|<[^>]+>|[^<]+/g)) {
        if (tok.startsWith('<!--')) continue;
        if (!tok.startsWith('<')) {
            const text = decode(tok).replace(/\s+/g, ' ');
            if (!text.trim() && !para) continue;
            const run = { text, ...current() };
            const runs = open().runs;
            const prev = runs.at(-1);
            // 모양이 같은 글은 한 덩어리로
            if (prev?.text !== undefined && JSON.stringify({ ...prev, text }) === JSON.stringify(run))
                prev.text += text;
            else runs.push(run);
            continue;
        }
        const end = tok[1] === '/';
        const name = /^<\/?\s*([a-z0-9]+)/i.exec(tok)?.[1]?.toLowerCase() ?? '';
        if (name === 'p' || name === 'li' || /^h[1-6]$/.test(name)) {
            close();
            if (!end) {
                open(alignOf(tok));
                if (name === 'li') para.runs.push({ text: '• ' });
                if (name[0] === 'h')
                    stack.push({ name, style: { bold: true, size: [0, 26, 22, 19, 17, 16, 15][name[1]] } });
            } else if (name[0] === 'h')
                stack.splice(
                    stack.findLastIndex(s => s.name === name),
                    1
                );
        } else if (name === 'br') {
            const align = para?.align;
            close();
            open(align);
        } else if (name === 'figure') {
            if (end) figure = null;
            else {
                close();
                const width = /^(\d+)px$/.exec(styleOf(tok, 'width'));
                figure = {
                    width: width ? Number(width[1]) : null,
                    align: styleOf(tok, 'margin-left') === 'auto' ? 'center' : 'left',
                };
            }
        } else if (name === 'img') {
            const url = photoUrl(attrOf(tok, 'src'));
            if (!url) continue;
            const emoji = emojiKind(tok, url);
            if (emoji) open().runs.push({ emoji: url, ...(emoji === 'inline' && { inline: true }) });
            else {
                close();
                blocks.push({
                    photo: url,
                    ...(figure?.width && { width: figure.width }),
                    align: figure?.align ?? 'center',
                });
            }
        } else if (name === 'iframe') {
            if (!end) {
                close();
                blocks.push({ video: true });
            }
        } else if (name === 'span' || name in INLINE) {
            if (end) {
                const i = stack.findLastIndex(s => s.name === name);
                if (i >= 0) stack.splice(i, 1);
            } else stack.push({ name, style: inlineStyle(name, tok) });
        }
    }
    close();
    return blocks;
}

function bodyOf(content, photos) {
    const html = content?.content ? String(content.content) : '';
    const body = html
        ? parseBody(html)
        : String(content?.textContent ?? '')
              .split(/<br\s*\/?>|\n/i)
              .map(line => ({ align: 'left', runs: line.trim() ? [{ text: decode(line.trim()) }] : [] }));
    // 본문에 사진이 안 들어 있으면 첨부 사진을 글 뒤에
    if (!body.some(b => b.photo))
        for (const p of Array.isArray(photos) ? photos : []) {
            const url = photoUrl(p?.url);
            if (url) body.push({ photo: url, align: 'center' });
        }
    // 앞뒤 빈 줄은 뺀다
    const blank = b => b.runs && !b.runs.length;
    while (body.length && blank(body[0])) body.shift();
    while (body.length && blank(body.at(-1))) body.pop();
    // 길이 제한: 글자 수·사진 수
    let chars = 0;
    let pics = 0;
    const out = [];
    for (const b of body) {
        if (b.photo) {
            if (++pics <= NOTICE_PHOTOS_MAX) out.push(b);
            continue;
        }
        if (!b.runs) {
            out.push(b);
            continue;
        }
        if (chars >= NOTICE_TEXT_MAX) continue;
        const runs = [];
        for (const r of b.runs) {
            if (r.emoji || chars < NOTICE_TEXT_MAX) runs.push(r.text ? { ...r } : r);
            if (!r.text) continue;
            const room = NOTICE_TEXT_MAX - chars;
            chars += r.text.length;
            if (r.text.length > room && runs.at(-1)?.text) runs.at(-1).text = `${r.text.slice(0, Math.max(room, 0))}…`;
        }
        out.push({ ...b, runs });
    }
    return out;
}

// 그림에 넣을 값만 고른다(조회수·좋아요는 볼 때마다 바뀌어 다시 그리게 되므로 뺀다). 글이 없으면 post는 null
const postOf = p => ({
    titleNo: p.titleNo,
    title: String(p.titleName ?? '').trim(),
    date: String(p.regDate ?? ''),
    category: String(p.display?.bbsName ?? ''),
    body: bodyOf(p.content, p.photos),
});
export function noticeOf(board, soopId) {
    const [p] = recentOwnPosts(board, soopId, 1);
    return p ? { name: p.userNick || null, post: postOf(p) } : { name: null, post: null };
}

// 쿠키로 먼저 읽고, 쿠키가 없거나 거절되면(만료) 쿠키 없이
async function withCookie(read, cookieOf) {
    const cookie = await cookieOf().catch(() => '');
    if (cookie) {
        try {
            return await read(cookie);
        } catch {
            /* 공개 글로 */
        }
    }
    return read('');
}

// 글 하나(번호로). 게시판과 같은 API의 /post/<번호>. 오류 문구에는 쿠키를 넣지 않는다
async function readPost(soopId, titleNo, { cookie = '', fetcher = fetch, timeoutMs = 8000 } = {}) {
    let lastError;
    for (const host of SOOP_HOSTS) {
        try {
            const headers = { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' };
            if (cookie) {
                headers.Cookie = cookie;
                headers.Referer = stationPostUrl(soopId, titleNo);
            }
            const url = `https://${host}/v1.1/channel/${encodeURIComponent(soopId)}/post/${encodeURIComponent(titleNo)}`;
            const res = await fetcher(url, { headers, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
            if (!res.ok) throw new Error(`SOOP 글 HTTP ${res.status}`);
            const post = await res.json();
            if (post?.titleNo === undefined) throw new Error('SOOP 글 응답 형식이 바뀌었습니다');
            return post;
        } catch (e) {
            lastError = e;
        }
    }
    throw lastError;
}

// 방송국마다(글마다) 30초 기억한다(SOOP이 잠깐 안 되면 직전 값을 쓴다)
const loaders = new Map();
const remembered = (key, label, load) => {
    let get = loaders.get(key);
    if (!get) {
        get = keepFresh(load, { label });
        loaders.set(key, get);
        if (loaders.size > 400) loaders.delete(loaders.keys().next().value);
    }
    return get();
};
const badId = () => Object.assign(new Error('SOOP ID가 올바르지 않습니다'), { status: 404 });
export function latestNotice(soopId, fetcher = fetch, cookieOf = currentCookie) {
    if (!validSoopId(soopId)) throw badId();
    return remembered(soopId, `${soopId} 공지`, async () =>
        noticeOf(await withCookie(cookie => readBoard(soopId, { cookie, fetcher }), cookieOf), soopId)
    );
}

// 글 번호로 고정한 공지(커뮤니티에 붙인 그림이 새 글이 와도 안 바뀌게). 방송국 주인이 쓴 글만, 없거나 남의 글이면 404
export function fixedNotice(soopId, titleNo, fetcher = fetch, cookieOf = currentCookie) {
    if (!validSoopId(soopId)) throw badId();
    if (!/^\d{1,15}$/.test(String(titleNo)))
        throw Object.assign(new Error('글 번호가 올바르지 않습니다'), { status: 404 });
    return remembered(`${soopId}/${titleNo}`, `${soopId} 공지 ${titleNo}`, async () => {
        let p;
        try {
            p = await withCookie(cookie => readPost(soopId, titleNo, { cookie, fetcher }), cookieOf);
        } catch (e) {
            if (/HTTP 4\d\d/.test(e.message)) throw Object.assign(new Error('없는 글입니다'), { status: 404 });
            throw e;
        }
        if (String(p.userId).toLowerCase() !== soopId || String(p.titleNo) !== String(titleNo))
            throw Object.assign(new Error('방송국 주인이 쓴 글이 아닙니다'), { status: 404 });
        return { name: p.userNick || null, post: postOf(p) };
    });
}
