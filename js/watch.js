// ─── Init ────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
    await window._headerPromise;

    const params = new URLSearchParams(location.search);
    const id     = params.get('id');
    const sport  = params.get('sport') || 'football';

    Utils.applySportTheme(sport);

    if (!id) { showWatchError(); return; }

    try {
        const data = await APIService.fetchEnrichment(id, sport);

        pageState = { data };
        drawWatch();
        hideWatchLoading();
        showWatchContent();

        // Os textos são montados em JS: a troca de idioma redesenha a página
        document.addEventListener('languagechange', () => { if (pageState) drawWatch(); });
    } catch (err) {
        console.error('Erro ao carregar partida:', err);
        showWatchError();
    }
});

// ─── Desenho da página ───────────────────────────
// Só duas coisas ficam: informações básicas da partida e escalação (mais o player).
let pageState = null;

function drawWatch() {
    const { data } = pageState;
    renderWatchHero(data);
    renderWatchVideo(data);
    if (data.home_team?.lineup || data.away_team?.lineup) {
        Elements.renderLineups(data.home_team, data.away_team);
    }
    updateWatchMetaTags(data);
}

function renderWatchHero(match) {
    const { homeGoals, awayGoals } = Utils.parseWinner(match.score?.fullTime?.home, match.score?.fullTime?.away);
    const hasScore = homeGoals !== null && awayGoals !== null;

    const compLogo = Utils.competitionLogoUrl(match.competition?.name, match.utcDate);
    const dateStr  = Utils.formatMatchDate(match.utcDate);

    // Fase vazia (null) não vira texto nem ocupa linha
    const phase = match.competition?.phase ? LanguageManager.translateText(match.competition.phase) : '';
    const place = Utils.matchLocation(match) || LanguageManager.t('cityUnknown');

    document.getElementById('watchHero').innerHTML = `
        <div class="score-overlay">
            <div class="logo-title-header">
                ${compLogo ? `<img src="${compLogo}" class="comp-logo" onerror="this.style.display='none'" alt="">` : ''}
                <h2 id="modalTitle">
                    <div class="section-title modal-title-competition">${LanguageManager.t(match.competition?.name) || ''}</div>
                    ${phase ? `<div class="modal-title-phase">${phase}</div>` : ''}
                </h2>
            </div>

            <!-- Desktop -->
            <div class="score-desktop">
                <span class="score-team-name">${LanguageManager.t(match.home_team.name) || ''}</span>
                ${match.home_team.logo ? `<img src="${match.home_team.logo}" class="score-team-logo" onerror="this.style.display='none'" alt="">` : ''}
                <span class="score-value-modal">${hasScore ? homeGoals : ''} × ${hasScore ? awayGoals : ''}</span>
                ${match.away_team.logo ? `<img src="${match.away_team.logo}" class="score-team-logo" onerror="this.style.display='none'" alt="">` : ''}
                <span class="score-team-name">${LanguageManager.t(match.away_team.name) || '—'}</span>
            </div>

            <!-- Mobile -->
            <div class="score-mobile">
                <div class="score-mobile-row">
                    <div class="score-mobile-team">
                        ${match.home_team.logo ? `<img src="${match.home_team.logo}" class="score-mobile-logo" onerror="this.style.display='none'" alt="">` : ''}
                        <span class="score-team-name">${LanguageManager.t(match.home_team.name) || '—'}</span>
                    </div>
                    <span class="score-mobile-value">${hasScore ? homeGoals : ''}</span>
                </div>
                <div class="score-mobile-row">
                    <div class="score-mobile-team">
                        ${match.away_team.logo ? `<img src="${match.away_team.logo}" class="score-mobile-logo" onerror="this.style.display='none'" alt="">` : ''}
                        <span class="score-team-name">${LanguageManager.t(match.away_team.name) || '—'}</span>
                    </div>
                    <span class="score-mobile-value">${hasScore ? awayGoals : ''}</span>
                </div>
            </div>

            <div class="score-date-row">
                ${dateStr ? `<span>
                    <svg viewBox="0 0 12 15" fill="currentcolor" xmlns="http://www.w3.org/2000/svg" class="cf-icon-svg">
                        <path d="M11.882 3.187a.476.476 0 0 1 .475.475v11.063a.476.476 0 0 1-.475.475H1.118a.476.476 0 0 1-.475-.475V3.662a.476.476 0 0 1 .475-.475h1.328v.721a1.425 1.425 0 0 0 2.85 0v-.72H7.71v.72a1.425 1.425 0 0 0 2.85 0v-.72zm-.634 3.37H1.752v7.535h9.496zm-7.384.821H2.621V8.67h1.243zm0 2.292H2.621v1.292h1.243zm0 2.292H2.621v1.291h1.243zm.561-8.054V2.475a.554.554 0 1 0-1.108 0v1.433a.554.554 0 1 0 1.108 0zm1.613 3.47H4.794V8.67h1.244zm0 2.292H4.794v1.292h1.244zm0 2.292H4.794v1.291h1.244zm2.174-4.584H6.968V8.67h1.244zm0 2.292H6.968v1.292h1.244zm0 2.292H6.968v1.291h1.244zm1.477-8.054V2.475a.554.554 0 0 0-1.108 0v1.433a.554.554 0 0 0 1.108 0zm.696 3.47H9.142V8.67h1.243zm0 2.292H9.142v1.292h1.243zm0 2.292H9.142v1.291h1.243z"/>
                    </svg>
                    ${dateStr}</span>` : ''}
                ${place ? `<span>
                    <svg viewBox="0 0 18 32" version="1.1" xmlns="http://www.w3.org/2000/svg">
                        <g id="Page-1" stroke="none" stroke-width="1" fill="none" fill-rule="evenodd" sketch:type="MSPage">
                            <g id="Icon-Set" sketch:type="MSLayerGroup" transform="translate(-104.000000, -411.000000)" fill="currentcolor">
                                <path d="M116,426 C114.343,426 113,424.657 113,423 C113,421.343 114.343,420 116,420 C117.657,420 119,421.343 119,423 C119,424.657 117.657,426 116,426 L116,426 Z M116,418 C113.239,418 111,420.238 111,423 C111,425.762 113.239,428 116,428 C118.761,428 121,425.762 121,423 C121,420.238 118.761,418 116,418 L116,418 Z M116,440 C114.337,440.009 106,427.181 106,423 C106,417.478 110.477,413 116,413 C121.523,413 126,417.478 126,423 C126,427.125 117.637,440.009 116,440 L116,440 Z M116,411 C109.373,411 104,416.373 104,423 C104,428.018 114.005,443.011 116,443 C117.964,443.011 128,427.95 128,423 C128,416.373 122.627,411 116,411 L116,411 Z" id="location" sketch:type="MSShapeGroup"></path>
                            </g>
                        </g>
                    </svg>
                    ${Utils.escapeHtml(place)}
                </span>` : ''}
            </div>
        </div>
    `;
}

function renderWatchVideo(raw) {
    const embedUrl    = raw.media?.embed_video || '';
    const iframe      = document.getElementById('videoPlayer');
    const placeholder = document.getElementById('videoPlaceholder');

    if (embedUrl) {
        if (iframe.getAttribute('src') !== embedUrl) iframe.src = embedUrl;   // não recarrega o vídeo ao trocar de idioma
        iframe.hidden = false;
        placeholder.hidden = true;
    } else {
        iframe.hidden = true;
        placeholder.hidden = false;
    }
}

// ─── Meta tags ────────────────────────────────────
function updateWatchMetaTags(match) {
    const home  = LanguageManager.t(match.home_team.name) || '';
    const away  = LanguageManager.t(match.away_team.name) || '';
    const comp  = LanguageManager.t(match.competition?.name) || '';
    const title = `${home} vs ${away} - ${comp}`;
    const desc  = `Assista ${home} ${match.score?.fullTime?.home ?? ''} x ${match.score?.fullTime?.away ?? ''} ${away} - ${comp}`;

    document.title = title + ' — Arquivos Dimas';

    const set = (id, val) => document.getElementById(id)?.setAttribute('content', val);
    set('og-title',            title);
    set('og-description',      desc);
    set('twitter-title',       title);
    set('twitter-description', desc);
    document.getElementById('twitter-url')?.setAttribute('content', location.href);
}

// ─── Estado da página ─────────────────────────────
function hideWatchLoading() { document.getElementById('watchLoading').style.display = 'none';  }
function showWatchContent() { document.getElementById('watchContent').style.display  = 'block'; }
function showWatchError()   {
    hideWatchLoading();
    document.getElementById('watchError').style.display = 'block';
}
