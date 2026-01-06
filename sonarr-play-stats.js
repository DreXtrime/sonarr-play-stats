// ==UserScript==
// @name         New Userscript
// @namespace    http://tampermonkey.net/
// @version      2026-01-05
// @description  try to take over the world!
// @author       You
// @match        https://sonarr.piraadilaev.xyz/sonarr
// @match        https://sonarr.piraadilaev.xyz/sonarr/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=piraadilaev.xyz
// @grant        GM_xmlhttpRequest
// ==/UserScript==


/********************
 * CONFIG – CHANGE THESE
 ********************/


(() => {
    'use strict';

    const SONARR_BASE = 'https://sonarr.piraadilaev.xyz:443/sonarr';
    const SONARR_API_KEY = '8ac207dac84c4d89b21ce1f9d1fd0d7e';

    const TAUTULLI_BASE = 'https://tautulli.piraadilaev.xyz:443/plexpy';
    const TAUTULLI_API_KEY = '80cff997d5fc40cc9b7d614752a21005';

    function gmGetJSON(url) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'GET',
                url,
                onload: res => {
                    try {
                        resolve(JSON.parse(res.responseText));
                    } catch (e) {
                        reject(e);
                    }
                },
                onerror: reject
            });
        });
    }


    async function fetchSonarrSeries() {
        const url = `${SONARR_BASE}/api/v3/series?apikey=${SONARR_API_KEY}`;
        return await gmGetJSON(url);
    }

    function getSeriesTvdbIdFromPage() {
        return new Promise((resolve) => {
            const linksButton = document.querySelector('span.SeriesDetails-detailsLabel-kMLz7 span.SeriesDetails-links-na5tR')?.parentElement?.parentElement;
            if (linksButton) {
                linksButton.dispatchEvent(new MouseEvent('mouseover', {bubbles: true}));
            }

            const observer = new MutationObserver(() => {
                const tvdbLink = Array.from(document.querySelectorAll('a.SeriesDetailsLinks-link-RfjeR'))
                    .find(a => a.textContent.trim().includes('The TVDB') || a.href.includes('thetvdb.com'))?.href;

                if (tvdbLink) {
                    observer.disconnect();
                    const id = new URL(tvdbLink).searchParams.get('id');
                    console.log(id);
                    resolve(id);
                }
            });

            observer.observe(document.body, { childList: true, subtree: true });

            setTimeout(() => {
                observer.disconnect();
                resolve(null);
            }, 7000);
        });
    }

    function getSeriesTitleFromPage() {
        return document.querySelector('.SeriesDetails-title-pJv1g')?.textContent.trim() || document.title
    }

    function getSonarrIdFromPage() {
        const img = document.querySelector('img.SeriesDetails-poster-N61yW');
        const src = img?.src || img?.getAttribute('src');
        return src.match(/\/MediaCover\/(\d+)\//)?.[1];
    }

    async function fetchSonarrEpisodes(sonarrId) {
        const url = `${SONARR_BASE}/api/v3/episode?apikey=${SONARR_API_KEY}&seriesId=${sonarrId}`
        return await gmGetJSON(url);
    }

    async function fetchTautulliShowRatingKey(title, tvdbId) {
        const url = `${TAUTULLI_BASE}/api/v2?apikey=${TAUTULLI_API_KEY}&cmd=search&query=${title}&limit=100`;
        const response = await gmGetJSON(url);
        const results = response.response.data.results_list;
        const show = results.show.find(item => {
            if (item.guids && Array.isArray(item.guids)) {
                return item.guids.some(g => g.includes(`tvdb://${tvdbId}`));
            }
        });
        return show ? show.rating_key : null;
    }

    async function fetchTautulliShowHistory(ratingKey) {
        const url = `${TAUTULLI_BASE}/api/v2?apikey=${TAUTULLI_API_KEY}&cmd=get_history&grandparent_rating_key=${ratingKey}`
        return await gmGetJSON(url);
    }

    function mapWatchData(sonarrSeriesData, tautulliShowHistory) {
        const history = tautulliShowHistory.response?.data?.data || [];

        const watchedBy = {};

        sonarrSeriesData.forEach(ep => {
            if (ep.seasonNumber === 0) return;

            const key = `S${String(ep.seasonNumber).padStart(2,'0')}E${String(ep.episodeNumber).padStart(2,'0')}`;
            const titleLower = ep.title.toLowerCase();

            const watchers = new Set();

            history.forEach(entry => {
                if (entry.percent_complete >= 90 &&
                    entry.full_title &&
                    entry.full_title.toLowerCase().includes(titleLower)) {
                    watchers.add(entry.friendly_name);
                }
            });

            if (watchers.size > 0) {
                watchedBy[key] = Array.from(watchers);
            }
        });

        return watchedBy;
    }

    function injectUi(watchedBy) {
        document.querySelectorAll('.watched-cell, .watched-header').forEach(el => el.remove());

        document.querySelectorAll('table.Table-table-uAtH3').forEach(table => {
            let thead = table.querySelector('thead tr');
            if (!thead) {
                thead = table.querySelector('thead')?.querySelector('tr') || table.createTHead().insertRow();
            }
            if (!thead.querySelector('.watched-header')) {
                const th = document.createElement('th');
                th.className = 'TableHeaderCell-headerCell-aJDuw watched-header';
                th.textContent = 'Watched By';
                thead.appendChild(th);
            }

            table.querySelectorAll('tbody tr.TableRow-row-lgbLy').forEach(row => {
                const epCell = row.querySelector('.EpisodeRow-episodeNumber-TwYzX span span');
                if (!epCell) return;

                const seasonContainer = row.closest('.SeriesDetailsSeason-season-p4C0v');
                const seasonCell = seasonContainer?.querySelector('.SeriesDetailsSeason-seasonNumber-rIQja');
                const seasonNum = seasonCell?.textContent.match(/\d+/)?.[0] ?? '01';

                const epNum = epCell.textContent.trim().padStart(2, '0');
                const key = `S${seasonNum.padStart(2, '0')}E${epNum}`;

                const users = watchedBy[key] ?? [];
                const text = users.length ? users.join(', ') : '—';

                const td = document.createElement('td');
                td.className = 'TableRowCell-cell-giPrj watched-cell';
                td.textContent = text;
                td.style.whiteSpace = 'nowrap';
                row.appendChild(td);
            });
        });
    }
    /********************
     * MAIN
     ********************/



    async function main() {
        console.log("main method running...");

        Array.from(document.querySelectorAll('button.PageToolbarButton-toolbarButton-j8a_b'))
            .find(btn => btn.textContent.includes('Expand All'))?.click();

        const sonarrFullData = await fetchSonarrSeries();

        const tvdbId = await getSeriesTvdbIdFromPage()
        const showTitle = await getSeriesTitleFromPage();
        const sonarrId = await getSonarrIdFromPage();
        const ratingKey = await fetchTautulliShowRatingKey(showTitle, tvdbId);

        const sonarrSeriesData = await fetchSonarrEpisodes(sonarrId);
        const tautulliShowHistory = await fetchTautulliShowHistory(ratingKey);

        const watchDataMap = mapWatchData(sonarrSeriesData, tautulliShowHistory)

        console.log("tvdbId: ", tvdbId);
        console.log("showTitle: ", showTitle);
        console.log("sonarrId: ", sonarrId);
        console.log("ratingKey: ", ratingKey);
        console.log("episodeData: ", sonarrSeriesData);
        console.log("episodeHistory: ", tautulliShowHistory);
        console.log("watchData", watchDataMap);

        injectUi(watchDataMap)
    }

    function addReloadButton() {
        if (document.getElementById('rerun-script-btn')) return;

        const btn = document.createElement('button');
        btn.id = 'rerun-script-btn';
        btn.textContent = 'Rerun Watch Script';
        btn.style.position = 'fixed';
        btn.style.bottom = '20px';
        btn.style.right = '80px';
        btn.style.zIndex = '9999';
        btn.style.padding = '10px';
        btn.style.background = '#007bff';
        btn.style.color = 'white';
        btn.style.border = 'none';
        btn.style.borderRadius = '5px';
        btn.style.cursor = 'pointer';

        Array.from(document.querySelectorAll('button.PageToolbarButton-toolbarButton-j8a_b'))
            .find(btn => btn.textContent.includes('Collapse All'))?.click();

        btn.onclick = () => main().catch(console.error);

        document.body.appendChild(btn);
    }

    addReloadButton();
})();
