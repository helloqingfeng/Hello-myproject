const cheerio = createCheerio()

const SITE_URL = 'https://www.pornhub.com'
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
const DEFAULT_HEADERS = {
    'User-Agent': USER_AGENT,
    'Referer': SITE_URL + '/',
    'Cookie': 'accessAgeDisclaimerPH=1; platform=pc; hasVisited=1',
}

let appConfig = {
    ver: 20261202,
    title: 'Pornhub',
    site: SITE_URL,
    tabs: [
        { name: '最多观看', ext: { type: 'o', val: 'mv' }, ui: 1 },
        { name: '最新发布', ext: { type: 'o', val: 'mr' }, ui: 1 },
        { name: '评分最高', ext: { type: 'o', val: 'tr' }, ui: 1 },
        { name: '华语精选', ext: { type: 'search', val: 'chinese' }, ui: 1 },
        { name: '韩国专区', ext: { type: 'search', val: 'korean' }, ui: 1 },
        { name: '日本专区', ext: { type: 'search', val: 'japanese' }, ui: 1 },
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

    $('li.pcVideoListItem, li[data-video-vkey], li.videoblock').each((_, el) => {
        const item = $(el)
        let vkey = item.attr('data-video-vkey') || item.attr('_vkey')
        const link = item.find('a[href*="viewkey="], .title a, a.linkVideoThumb').first()
        let href = link.attr('href') || ''
        
        if (!vkey && href) {
            const m = href.match(/viewkey=([a-zA-Z0-9]+)/)
            if (m) vkey = m[1]
        }
        if (!vkey) return
        if (seen.has(vkey)) return
        seen.add(vkey)

        let title = link.attr('title') || item.find('.title a').text().trim() || item.find('a.linkVideoThumb').attr('title') || ''
        title = title.replace(/\s+/g, ' ').trim()
        if (!title) return

        let img = item.find('img').first()
        let cover = img.attr('data-thumb_url') || img.attr('data-src') || img.attr('data-mediumthumb') || img.attr('src') || ''
        if (cover.startsWith('//')) cover = 'https:' + cover

        const duration = item.find('.duration, var.duration').text().trim()
        const views = item.find('.views var, .views').text().trim()

        cards.push({
            vod_id: vkey,
            vod_name: title,
            vod_pic: cover,
            vod_remarks: duration || views || 'HD',
            ext: {
                vkey: vkey,
                url: `${SITE_URL}/view_video.php?viewkey=${vkey}`,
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
    let url = ''

    if (ext.type === 'o') {
        url = `${SITE_URL}/video?o=${ext.val}&page=${page}`
    } else if (ext.type === 'search') {
        url = `${SITE_URL}/video/search?search=${encodeURIComponent(ext.val)}&page=${page}`
    } else {
        url = `${SITE_URL}/video?o=mv&page=${page}`
    }

    const res = await $fetch.get(url, { headers: DEFAULT_HEADERS })
    const html = getHtml(res)
    const cards = parseCards(html)
    return jsonify({ list: cards })
}

function extractMediaDefinitions(html) {
    if (!html) return []
    let idx = html.indexOf('"mediaDefinitions"')
    if (idx < 0) idx = html.indexOf('mediaDefinitions')
    if (idx < 0) return []
    const start = html.indexOf('[', idx)
    if (start < 0) return []

    let depth = 0
    let inStr = false
    let quoteChar = ''
    let esc = false
    for (let i = start; i < html.length; i++) {
        const ch = html[i]
        if (esc) {
            esc = false
            continue
        }
        if (ch === '\\') {
            esc = true
            continue
        }
        if (inStr) {
            if (ch === quoteChar) inStr = false
            continue
        }
        if (ch === '"' || ch === "'") {
            inStr = true
            quoteChar = ch
            continue
        }
        if (ch === '[') {
            depth++
        } else if (ch === ']') {
            depth--
            if (depth === 0) {
                try {
                    const parsed = JSON.parse(html.slice(start, i + 1))
                    return Array.isArray(parsed) ? parsed : []
                } catch (e) {
                    return []
                }
            }
        }
    }
    return []
}

async function getTracks(ext) {
    ext = argsify(ext)
    let vkey = ext.vkey || ''
    const detailUrl = ext.url || ''

    if (!vkey && detailUrl) {
        const m = detailUrl.match(/viewkey=([a-zA-Z0-9]+)/)
        if (m) vkey = m[1]
    }

    const tracks = []
    let mediaDefs = []

    // 1. 优先尝试从 embed 接口快速提取
    if (vkey) {
        try {
            const embedUrl = `${SITE_URL}/embed/${vkey}`
            const res = await $fetch.get(embedUrl, {
                headers: {
                    ...DEFAULT_HEADERS,
                    'Referer': SITE_URL + '/',
                },
            })
            const html = getHtml(res)
            mediaDefs = extractMediaDefinitions(html)
        } catch (e) {}
    }

    // 2. 如果 embed 没取到，访问详情页抓取 flashvars
    if ((!mediaDefs || mediaDefs.length === 0) && detailUrl) {
        try {
            const res = await $fetch.get(detailUrl, { headers: DEFAULT_HEADERS })
            const html = getHtml(res)
            mediaDefs = extractMediaDefinitions(html)
        } catch (e) {}
    }

    if (Array.isArray(mediaDefs) && mediaDefs.length > 0) {
        // 先排 HLS 流，后排 MP4 直链
        const hlsList = mediaDefs.filter(d => (d.format === 'hls' || (d.videoUrl && d.videoUrl.includes('.m3u8'))) && d.videoUrl)
        const mp4List = mediaDefs.filter(d => d.format === 'mp4' && d.videoUrl && !d.videoUrl.includes('/video/get_media'))
        const mp4ApiList = mediaDefs.filter(d => d.format === 'mp4' && d.videoUrl && d.videoUrl.includes('/video/get_media'))

        hlsList.forEach((item) => {
            const quality = item.quality ? (Array.isArray(item.quality) ? item.quality.join('/') : item.quality) + 'p' : '自适应'
            tracks.push({
                name: `HLS 超清 (${quality})`,
                pan: '',
                ext: { url: item.videoUrl, referer: SITE_URL + '/' },
            })
        })

        mp4List.forEach((item) => {
            const quality = item.quality ? (Array.isArray(item.quality) ? item.quality.join('/') : item.quality) + 'p' : '标清'
            tracks.push({
                name: `MP4 直链 (${quality})`,
                pan: '',
                ext: { url: item.videoUrl, referer: SITE_URL + '/' },
            })
        })

        // 若无 HLS 且存在 get_media 接口，则请求接口解析实际 MP4 直链
        if (hlsList.length === 0 && mp4List.length === 0 && mp4ApiList.length > 0) {
            try {
                const apiRes = await $fetch.get(mp4ApiList[0].videoUrl, { headers: DEFAULT_HEADERS })
                const apiRaw = getHtml(apiRes)
                const mp4Items = JSON.parse(apiRaw)
                if (Array.isArray(mp4Items)) {
                    mp4Items.forEach((item) => {
                        if (item && item.videoUrl) {
                            const quality = item.quality ? item.quality + 'p' : 'MP4'
                            tracks.push({
                                name: `MP4 直链 (${quality})`,
                                pan: '',
                                ext: { url: item.videoUrl, referer: SITE_URL + '/' },
                            })
                        }
                    })
                }
            } catch (e) {}
        }
    }

    return jsonify({
        list: [
            {
                title: '播放线路',
                tracks: tracks.length ? tracks : [{ name: '默认', pan: '', ext: { url: detailUrl || `${SITE_URL}/view_video.php?viewkey=${vkey}` } }],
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
    const url = `${SITE_URL}/video/search?search=${encodeURIComponent(keyword)}&page=${page}`

    const res = await $fetch.get(url, { headers: DEFAULT_HEADERS })
    const html = getHtml(res)
    const cards = parseCards(html)
    return jsonify({ list: cards })
}
