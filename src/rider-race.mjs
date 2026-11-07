// 캄몬라이더 10분 경기(오라클 서버가 매 10분 정각에 rider-race 브랜치로 올린다, scripts/rider-serve.sh).
export const RACE_EVERY_MIN = 10;

// 최신 경기 커밋. 브랜치 이름 주소(raw)는 5분 캐시라 정각에 바뀌지 않아, 그 순간 커밋 주소로 보낸다.
export async function latestRaceSha(token, fetcher = fetch) {
    const response = await fetcher('https://api.github.com/repos/ststats/badges/git/ref/heads/rider-race', {
        headers: {
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error('Race branch lookup failed');
    const sha = (await response.json())?.object?.sha;
    if (!/^[0-9a-f]{40}$/.test(sha || '')) throw new Error('Race branch lookup failed');
    return sha;
}

// 최신 경기 주소를 얼마나 기억할지(초). 올라오는 순간(정각 직후 30초)에는 기억하지 않고 매번 확인하고,
// 그 밖에는 다음 정각을 넘지 않게 최대 60초만 기억한다(러너가 늦어 30초 뒤에 올라와도 1분 안에 바뀐다).
export const FRESH_SEC = 30;
export const KEEP_MAX_SEC = 60;
export function raceCacheSeconds(now = Date.now()) {
    const into = now % (RACE_EVERY_MIN * 60000);
    return into < FRESH_SEC * 1000 ? 0 : Math.min(KEEP_MAX_SEC, Math.floor((RACE_EVERY_MIN * 60000 - into) / 1000));
}
