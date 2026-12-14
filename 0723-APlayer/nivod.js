const cheerio = createCheerio()

const SITE_URL = 'https://www.nivod.cc'
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const DEFAULT_HEADERS = {
    'User-Agent': UA,
    'Referer': SITE_URL + '/',
}

let appConfig = {
    ver: 20261214,
    title: '泥视频',
    site: SITE_URL,
    tabs: [
        { name: '电影', ext: { channel: 'movie' }, ui: 1 },
        { name: '电视剧', ext: { channel: 'tv' }, ui: 1 },
        { name: '综艺', ext: { channel: 'show' }, ui: 1 },
        { name: '动漫', ext: { channel: 'anime' }, ui: 1 },
    ],
}

function argsify(args) {
    if (typeof args === 'string') {
        try {
            return JSON.parse(args)
        } catch (e) {
            return {}
        }
    }
    return args || {}
}

function jsonify(obj) {
    return JSON.stringify(obj)
}

function getHtml(res) {
    if (!res) return ''
    if (typeof res === 'string') return res
    if (res.data !== undefined) return typeof res.data === 'string' ? res.data : JSON.stringify(res.data)
    if (typeof res.text === 'function') return res.text()
    return ''
}

function fullUrl(url) {
    if (!url) return ''
    if (url.startsWith('http://') || url.startsWith('https://')) return url
    if (url.startsWith('//')) return 'https:' + url
    return SITE_URL + (url.startsWith('/') ? '' : '/') + url
}

function parseCards(html) {
    const $ = cheerio.load(html)
    const cards = []
    const seen = new Set()

    $('.qy-mod-li').each((_, el) => {
        const item = $(el)
        const titleLink = item.find('.title-wrap a.link-txt[href*="/voddetail/"]').first()
        const thumbLink = item.find('a.qy-mod-link[href*="/voddetail/"]').first()
        const link = titleLink.length ? titleLink : thumbLink
        const rawHref = link.attr('href') || thumbLink.attr('href') || ''
        if (!rawHref) return

        const href = fullUrl(rawHref)
        if (seen.has(href)) return
        seen.add(href)

        let title = (titleLink.attr('title') || titleLink.text() || item.find('img').attr('alt') || '').replace(/\s+/g, ' ').trim()
        if (!title) return

        const img = item.find('img').first()
        let cover = img.attr('data-original') || img.attr('src') || ''
        if (!cover) {
            const coverStyle = item.find('.qy-mod-cover').attr('style') || ''
            const m = coverStyle.match(/url\(['"]?([^'")]+)['"]?\)/i)
            if (m && m[1]) cover = m[1]
        }
        cover = fullUrl(cover)

        const label = item.find('.qy-mod-label').first().text().replace(/\s+/g, ' ').trim()
        const score = item.find('.text-score').first().text().replace(/\s+/g, ' ').trim()
        const remarks = label || (score ? `${score}分` : 'HD')

        cards.push({
            vod_id: href,
            vod_name: title,
            vod_pic: cover,
            vod_remarks: remarks,
            ext: {
                url: href,
                title: title,
                cover: cover,
            },
        })
    })

    return cards
}

async function getLocalInfo() {
    return jsonify({ api: SITE_URL })
}

async function getConfig() {
    return jsonify(appConfig)
}

async function getCards(ext) {
    ext = argsify(ext)
    const channel = ext.channel || 'movie'
    const page = ext.page || 1
    let url = `${SITE_URL}/class.html?channel=${encodeURIComponent(channel)}`
    if (page > 1) {
        url += `&page=${page}`
    }

    const res = await $fetch.get(url, { headers: DEFAULT_HEADERS })
    const html = getHtml(res)
    const cards = parseCards(html)
    return jsonify({ list: cards })
}

async function getTracks(ext) {
    ext = argsify(ext)
    const detailUrl = fullUrl(ext.url || '')
    if (!detailUrl) return jsonify({ list: [] })

    const res = await $fetch.get(detailUrl, { headers: DEFAULT_HEADERS })
    const html = getHtml(res)
    const $ = cheerio.load(html)

    const tracks = []
    const seen = new Set()

    $('a[href*="/vodplay/"]').each((_, el) => {
        const href = $(el).attr('href') || ''
        if (!href) return
        const fullPlay = fullUrl(href)
        if (seen.has(fullPlay)) return

        const text = $(el).text().replace(/\s+/g, ' ').trim()
        if (text === '播放' && tracks.length === 0) {
            // Skip generic "播放" button if episode list follows; fallback below if needed
            return
        }
        seen.add(fullPlay)
        tracks.push({
            name: text || `第${tracks.length + 1}集`,
            pan: '',
            ext: {
                url: fullPlay,
                referer: detailUrl,
            },
        })
    })

    if (tracks.length === 0) {
        const firstPlay = $('a[href*="/vodplay/"]').first().attr('href')
        if (firstPlay) {
            const fullPlay = fullUrl(firstPlay)
            tracks.push({
                name: '正片',
                pan: '',
                ext: {
                    url: fullPlay,
                    referer: detailUrl,
                },
            })
        }
    }

    return jsonify({
        list: [
            {
                title: '默认线路',
                tracks: tracks,
            },
        ],
    })
}

async function getPlayinfo(ext) {
    ext = argsify(ext)
    const playUrl = fullUrl(ext.url || '')
    if (!playUrl) return jsonify({ urls: [] })

    const referer = ext.referer || playUrl
    const m = playUrl.match(/\/vodplay\/([^\/]+)\/([^\/?#]+)/)
    const xhrUrl = m ? `${SITE_URL}/xhr_playinfo/${m[1]}-${m[2]}` : ''

    if (xhrUrl) {
        try {
            const res = await $fetch.get(xhrUrl, {
                headers: {
                    ...DEFAULT_HEADERS,
                    'Referer': playUrl,
                    'X-Requested-With': 'XMLHttpRequest',
                },
            })
            const raw = getHtml(res)
            const json = JSON.parse(raw)
            if (json && Array.isArray(json.pdatas)) {
                const rawUrls = json.pdatas
                    .map(p => (p && p.playurl ? String(p.playurl).trim() : ''))
                    .filter(u => u.startsWith('http'))
                const preferred = rawUrls.filter(u => !/jisuzyv\.com|ijycnd\.com/i.test(u))
                const fallback = rawUrls.filter(u => /jisuzyv\.com|ijycnd\.com/i.test(u))
                const urls = Array.from(new Set(preferred.concat(fallback)))
                if (urls.length > 0) {
                    return jsonify({
                        urls: urls,
                        headers: urls.map(() => ({
                            'User-Agent': UA,
                            'Referer': SITE_URL + '/',
                        })),
                    })
                }
            }
        } catch (e) {}
    }

    // Fallback: inspect playUrl HTML for xhr_playinfo or m3u8
    try {
        const res = await $fetch.get(playUrl, {
            headers: {
                ...DEFAULT_HEADERS,
                'Referer': referer,
            },
        })
        const html = getHtml(res)
        const m3u8Match = html.match(/https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*/g)
        if (m3u8Match && m3u8Match.length > 0) {
            return jsonify({
                urls: Array.from(new Set(m3u8Match)),
                headers: [{ 'User-Agent': UA, 'Referer': SITE_URL + '/' }],
            })
        }
    } catch (e) {}

    return jsonify({ urls: [playUrl] })
}

async function search(ext) {
    ext = argsify(ext)
    const keyword = ext.text || ext.keyword || ext.wd || ''
    if (!keyword) return jsonify({ list: [] })

    const url = `${SITE_URL}/search.html?keyword=${encodeURIComponent(keyword)}`
    const res = await $fetch.get(url, { headers: DEFAULT_HEADERS })
    const html = getHtml(res)
    const cards = parseCards(html)
    return jsonify({ list: cards })
}
