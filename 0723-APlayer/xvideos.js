const cheerio = createCheerio()

const SITE_URL = 'https://www.xvideos.com'
const USER_AGENT = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'

let appConfig = {
    ver: 20261202,
    title: 'XVIDEOS',
    site: SITE_URL,
    tabs: [
        { name: '最新发布', ext: { type: 'new' }, ui: 1 },
        { name: '最受欢迎', ext: { type: 'best' }, ui: 1 },
        { name: '华语精选', ext: { type: 'lang', slug: 'chinese' }, ui: 1 },
        { name: '韩国专区', ext: { type: 'search', tag: 'korean' }, ui: 1 },
        { name: '日本专区', ext: { type: 'lang', slug: 'japanese' }, ui: 1 },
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

function parseCards(html) {
    const $ = cheerio.load(html)
    const cards = []
    const seen = new Set()

    $('.thumb-block, div[id^="video_"]').each((_, el) => {
        const item = $(el)
        const titleLink = item.find('p.title a').first()
        const thumbLink = item.find('.thumb a').first()
        const link = titleLink.length ? titleLink : thumbLink
        let href = link.attr('href') || thumbLink.attr('href') || ''
        if (!href) return
        if (href.startsWith('/')) href = SITE_URL + href
        if (seen.has(href)) return
        seen.add(href)

        let title = (titleLink.attr('title') || titleLink.text() || '').replace(/\s+/g, ' ').trim()
        if (!title || /^\d+p(?:CC)?$/i.test(title)) {
            const fallbackTitle = (thumbLink.attr('title') || '').replace(/\s+/g, ' ').trim()
            if (fallbackTitle && !/^\d+p(?:CC)?$/i.test(fallbackTitle)) {
                title = fallbackTitle
            } else {
                const pTitle = item.find('p.title').text().replace(/\s+/g, ' ').trim()
                if (pTitle) title = pTitle
            }
        }

        const img = item.find('img').first()
        let cover = img.attr('data-src') || img.attr('src') || ''
        const duration = item.find('.duration').first().text().trim() || 'HD'

        cards.push({
            vod_id: href,
            vod_name: title || 'Video',
            vod_pic: cover,
            vod_remarks: duration,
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
    const page = ext.page || 1
    let url = SITE_URL

    if (ext.type === 'new') {
        url = `${SITE_URL}/new/${page}/`
    } else if (ext.type === 'best') {
        url = `${SITE_URL}/best/${page}/`
    } else if (ext.type === 'lang' && ext.slug) {
        url = `${SITE_URL}/lang/${ext.slug}/${page}`
    } else if (ext.type === 'search' && ext.tag) {
        url = `${SITE_URL}/?k=${encodeURIComponent(ext.tag)}&p=${page}`
    } else {
        url = `${SITE_URL}/new/${page}/`
    }

    const res = await $fetch.get(url, {
        headers: {
            'User-Agent': USER_AGENT,
            'Referer': SITE_URL + '/',
            'Cookie': 'custom_lang=en',
        },
    })

    const html = getHtml(res)
    const cards = parseCards(html)
    return jsonify({ list: cards })
}

async function getTracks(ext) {
    ext = argsify(ext)
    const detailUrl = ext.url || ''
    if (!detailUrl) return jsonify({ list: [] })

    const res = await $fetch.get(detailUrl, {
        headers: {
            'User-Agent': USER_AGENT,
            'Referer': SITE_URL + '/',
            'Cookie': 'custom_lang=en',
        },
    })

    const html = getHtml(res)
    const tracks = []

    const hlsMatch = html.match(/html5player\.setVideoHLS\(['"]([^'"]+)['"]\)/)
    if (hlsMatch && hlsMatch[1]) {
        tracks.push({
            name: '超清原画 (HLS 多码率)',
            pan: '',
            ext: { url: hlsMatch[1], referer: SITE_URL + '/' },
        })
    }

    const highMatch = html.match(/html5player\.setVideoUrlHigh\(['"]([^'"]+)['"]\)/)
    if (highMatch && highMatch[1]) {
        tracks.push({
            name: '高清直链 (MP4)',
            pan: '',
            ext: { url: highMatch[1], referer: SITE_URL + '/' },
        })
    }

    const lowMatch = html.match(/html5player\.setVideoUrlLow\(['"]([^'"]+)['"]\)/)
    if (lowMatch && lowMatch[1]) {
        tracks.push({
            name: '标清直链 (MP4)',
            pan: '',
            ext: { url: lowMatch[1], referer: SITE_URL + '/' },
        })
    }

    return jsonify({
        list: [
            {
                title: '播放线路',
                tracks: tracks.length ? tracks : [{ name: '默认', pan: '', ext: { url: detailUrl } }],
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
    const url = `${SITE_URL}/?k=${encodeURIComponent(keyword)}&p=${page}`

    const res = await $fetch.get(url, {
        headers: {
            'User-Agent': USER_AGENT,
            'Referer': SITE_URL + '/',
            'Cookie': 'custom_lang=en',
        },
    })

    const html = getHtml(res)
    const cards = parseCards(html)
    return jsonify({ list: cards })
}
