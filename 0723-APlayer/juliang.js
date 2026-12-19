const API_BASE = 'https://api.juliang.live/api/provide/vod/'
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'

let appConfig = {
    ver: 20261219,
    title: '巨量资源',
    site: API_BASE,
    tabs: [
        { name: '最新更新', ext: { type: '' }, ui: 1 },
        { name: '电影', ext: { type: '1' }, ui: 1 },
        { name: '电视剧', ext: { type: '2' }, ui: 1 },
        { name: '动漫', ext: { type: '3' }, ui: 1 },
        { name: '综艺', ext: { type: '4' }, ui: 1 },
        { name: '短剧', ext: { type: '5' }, ui: 1 },
        { name: '动作片', ext: { type: '101' }, ui: 1 },
        { name: '喜剧片', ext: { type: '102' }, ui: 1 },
        { name: '爱情片', ext: { type: '103' }, ui: 1 },
        { name: '科幻片', ext: { type: '104' }, ui: 1 },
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

function parseJson(res) {
    if (!res) return null
    const raw = res.data !== undefined ? res.data : (typeof res.text === 'function' ? res.text() : res)
    if (typeof raw === 'object') return raw
    try {
        return JSON.parse(String(raw))
    } catch (e) {
        return null
    }
}

function parseTracks(playFromStr, playUrlStr) {
    const groups = []
    const froms = String(playFromStr || '').split('$$$')
    const urlGroups = String(playUrlStr || '').split('$$$')

    froms.forEach((fromKey, i) => {
        const rawUrlStr = urlGroups[i] || ''
        if (!rawUrlStr) return

        const tracks = []
        rawUrlStr.split('#').forEach((ep, idx) => {
            if (!ep) return
            const parts = ep.split('$')
            const name = parts.length >= 2 ? (parts[0].trim() || `第${idx + 1}集`) : `第${idx + 1}集`
            const playUrl = (parts.length >= 2 ? parts[1] : parts[0]).trim()
            if (playUrl && /^https?:\/\//i.test(playUrl)) {
                tracks.push({
                    name,
                    pan: '',
                    ext: { url: playUrl },
                })
            }
        })

        if (tracks.length > 0) {
            const hasM3u8 = tracks.some(t => /\.m3u8/i.test(t.ext.url))
            groups.push({
                title: fromKey || `线路${i + 1}`,
                tracks,
                hasM3u8,
            })
        }
    })

    const m3u8Groups = groups.filter(g => g.hasM3u8)
    return (m3u8Groups.length > 0 ? m3u8Groups : groups).map(g => ({
        title: g.title,
        tracks: g.tracks,
    }))
}

async function getLocalInfo() {
    return jsonify({ api: API_BASE })
}

async function getConfig() {
    return jsonify(appConfig)
}

async function getCards(ext) {
    ext = argsify(ext)
    const page = ext.page || 1
    const type = ext.type || ''
    const url = type
        ? `${API_BASE}?ac=detail&t=${encodeURIComponent(type)}&pg=${page}`
        : `${API_BASE}?ac=detail&pg=${page}`

    const res = await $fetch.get(url, {
        headers: { 'User-Agent': UA },
    })
    const json = parseJson(res)
    const list = []

    if (json && Array.isArray(json.list)) {
        json.list.forEach((item) => {
            if (!item || !item.vod_id) return
            list.push({
                vod_id: String(item.vod_id),
                vod_name: item.vod_name || '',
                vod_pic: item.vod_pic || '',
                vod_remarks: item.vod_remarks || `${item.vod_year || ''} ${item.type_name || ''}`.trim() || 'HD',
                ext: { id: String(item.vod_id), play_from: item.vod_play_from || '', play_url: item.vod_play_url || '' },
            })
        })
    }

    return jsonify({ list })
}

async function getTracks(ext) {
    ext = argsify(ext)
    if (ext.play_url) {
        return jsonify({ list: parseTracks(ext.play_from || '', ext.play_url) })
    }
    const id = ext.id || ext.vod_id || ''
    if (!id) return jsonify({ list: [] })

    const url = `${API_BASE}?ac=detail&ids=${encodeURIComponent(id)}`
    const res = await $fetch.get(url, {
        headers: { 'User-Agent': UA },
    })
    const json = parseJson(res)
    if (json && Array.isArray(json.list) && json.list.length > 0) {
        const item = json.list[0]
        return jsonify({ list: parseTracks(item.vod_play_from, item.vod_play_url) })
    }

    return jsonify({ list: [] })
}

async function getPlayinfo(ext) {
    ext = argsify(ext)
    const url = ext.url || ''
    if (!url) return jsonify({ urls: [] })
    return jsonify({
        urls: [url],
        headers: [{ 'User-Agent': UA }],
    })
}

async function search(ext) {
    ext = argsify(ext)
    const keyword = ext.text || ext.keyword || ext.wd || ''
    const page = ext.page || 1
    if (!keyword) return jsonify({ list: [] })

    const url = `${API_BASE}?ac=detail&wd=${encodeURIComponent(keyword)}&pg=${page}`
    const res = await $fetch.get(url, {
        headers: { 'User-Agent': UA },
    })
    const json = parseJson(res)
    const list = []

    if (json && Array.isArray(json.list)) {
        json.list.forEach((item) => {
            if (!item || !item.vod_id) return
            list.push({
                vod_id: String(item.vod_id),
                vod_name: item.vod_name || '',
                vod_pic: item.vod_pic || '',
                vod_remarks: item.vod_remarks || `${item.vod_year || ''} ${item.type_name || ''}`.trim() || 'HD',
                ext: { id: String(item.vod_id), play_from: item.vod_play_from || '', play_url: item.vod_play_url || '' },
            })
        })
    }

    return jsonify({ list })
}
