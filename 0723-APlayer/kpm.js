const cheerio = createCheerio()

const SITE_URL = 'https://koreanpornmovie.com'
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
const DEFAULT_HEADERS = {
    'User-Agent': USER_AGENT,
    'Referer': SITE_URL + '/',
}

let appConfig = {
    ver: 20261118,
    title: 'KoreanPornMovie',
    site: SITE_URL,
    tabs: [
        { name: '最新收录', ext: { type: 'latest' }, ui: 1 },
        { name: '韩国三级/限制级', ext: { type: 'cat', slug: 'korean' }, ui: 1 },
        { name: '韩国主播/BJ', ext: { type: 'tag', slug: 'korean-bj' }, ui: 1 },
        { name: '无码专区', ext: { type: 'tag', slug: 'uncensored' }, ui: 1 },
        { name: '长篇电影', ext: { type: 'tag', slug: 'korean-adult-movies' }, ui: 1 },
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

function b64Decode(str) {
    if (typeof atob === 'function') {
        try {
            return atob(str)
        } catch (e) {}
    }
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
    let output = ''
    str = String(str).replace(/=+$/, '')
    for (let bc = 0, bs, buffer, idx = 0; (buffer = str.charAt(idx++)); ~buffer && ((bs = bc % 4 ? bs * 64 + buffer : buffer), bc++ % 4) ? (output += String.fromCharCode(255 & (bs >> ((-2 * bc) & 6)))) : 0) {
        buffer = chars.indexOf(buffer)
    }
    return output
}

function parseCards(html) {
    const $ = cheerio.load(html)
    const cards = []
    const seen = new Set()

    $('article.loop-video, article[data-post-id]').each((_, el) => {
        const item = $(el)
        const link = item.find('a[href*="koreanpornmovie.com"]').first()
        let href = link.attr('href') || ''
        if (!href) return
        if (seen.has(href)) return
        seen.add(href)

        let title = link.attr('title') || item.find('h2, .post-title, .video-title').text().trim() || ''
        title = title.replace(/\s+/g, ' ').trim()
        if (!title) return

        let img = item.find('img.video-main-thumb, img').first()
        let cover = img.attr('src') || img.attr('data-src') || ''

        let duration = item.find('.duration').text().trim()

        cards.push({
            vod_id: href,
            vod_name: title,
            vod_pic: cover,
            vod_remarks: duration || 'HD',
            ext: {
                url: href,
                title: title,
                cover: cover,
            },
        })
    })

    return cards
}

async function getConfig() {
    return jsonify(appConfig)
}

async function getCards(ext) {
    ext = argsify(ext)
    const page = ext.page || 1
    let url = SITE_URL + '/'

    if (ext.type === 'cat') {
        url = `${SITE_URL}/category/${ext.slug}/`
    } else if (ext.type === 'tag') {
        url = `${SITE_URL}/tag/${ext.slug}/`
    }

    if (page > 1) {
        url = url.replace(/\/$/, '') + `/page/${page}/`
    }

    const res = await $fetch.get(url, { headers: DEFAULT_HEADERS })
    const html = getHtml(res)
    const cards = parseCards(html)
    return jsonify({ list: cards })
}

async function getTracks(ext) {
    ext = argsify(ext)
    const detailUrl = ext.url || ''

    if (!detailUrl) {
        return jsonify({ list: [] })
    }

    const res = await $fetch.get(detailUrl, { headers: DEFAULT_HEADERS })
    const html = getHtml(res)
    const tracks = []

    // 匹配 clean-tube-player 中的 q 参数 (Base64)
    const qMatch = html.match(/player-x\.php\?q=([a-zA-Z0-9+/=]+)/)
    if (qMatch && qMatch[1]) {
        try {
            let decoded = b64Decode(qMatch[1])
            try {
                decoded = decodeURIComponent(decoded)
            } catch (e) {}

            const streamMatch = decoded.match(/src=["'](https?:\/\/[^"']+\.mp4[^"']*)["']/) || decoded.match(/(https?:\/\/[^\s"'<>]+\.mp4[^\s"'<>]*)/)
            if (streamMatch && streamMatch[1]) {
                tracks.push({
                    name: '原画 MP4 直链',
                    pan: '',
                    ext: {
                        url: streamMatch[1],
                        referer: detailUrl,
                    },
                })
            }
        } catch (e) {
            console.log('Error decoding q parameter: ' + e)
        }
    }

    // 兜底直接扫描 HTML 中的 mp4 / m3u8
    if (tracks.length === 0) {
        const directMp4 = html.match(/(https?:\/\/koreanporn\.stream\/[^\s"'<>]+\.mp4)/)
        if (directMp4 && directMp4[1]) {
            tracks.push({
                name: '官方原画 MP4',
                pan: '',
                ext: {
                    url: directMp4[1],
                    referer: detailUrl,
                },
            })
        }
    }

    return jsonify({
        list: [
            {
                title: '播放线路',
                tracks: tracks.length ? tracks : [{ name: '网页备用', pan: '', ext: { url: detailUrl } }],
            },
        ],
    })
}

async function getPlayinfo(ext) {
    ext = argsify(ext)
    const url = ext.url || ''
    const referer = ext.referer || SITE_URL + '/'
    return jsonify({
        urls: [url],
        headers: [
            {
                'User-Agent': USER_AGENT,
                'Referer': referer,
            },
        ],
    })
}

async function search(ext) {
    ext = argsify(ext)
    const keyword = ext.text || ext.wd || ''
    const page = ext.page || 1
    let url = `${SITE_URL}/?s=${encodeURIComponent(keyword)}`
    if (page > 1) {
        url = `${SITE_URL}/page/${page}/?s=${encodeURIComponent(keyword)}`
    }

    const res = await $fetch.get(url, { headers: DEFAULT_HEADERS })
    const html = getHtml(res)
    const cards = parseCards(html)
    return jsonify({ list: cards })
}
