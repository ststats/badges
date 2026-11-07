// 최근 공지 뱃지를 누르면 오는 곳: /soop/<SOOP ID>/notice → 지금 가장 최근 글로 보낸다(못 읽으면 게시판).
// 붙여 넣은 링크는 그대로라도 늘 최신 글로 간다. ?format=json이면 뱃지 모음 화면용 { name, titleNo }(글쓴이 닉네임·최신 글 번호).
import { query, sendJson } from '../src/http.mjs';
import { validSoopId } from '../src/lib.mjs';
import { latestNotice, stationBoardUrl, stationPostUrl } from '../src/notice.mjs';

export default async function handler(req, res) {
    const id = (query(req).get('id') || '').toLowerCase();
    if (!validSoopId(id)) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        return res.end('없는 방송국입니다');
    }
    if (query(req).get('format') === 'json') {
        try {
            const { name, post } = await latestNotice(id);
            return sendJson(res, 200, { name, titleNo: post?.titleNo ?? null });
        } catch {
            return sendJson(res, 502, { error: '게시판을 읽지 못했습니다' });
        }
    }
    let to = stationBoardUrl(id);
    try {
        const { post } = await latestNotice(id);
        if (post) to = stationPostUrl(id, post.titleNo);
    } catch (e) {
        console.error(e);
    }
    res.statusCode = 302;
    res.setHeader('Location', to);
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=600');
    res.end();
}
