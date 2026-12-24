// ─── Init ────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
    await window._headerPromise;

    const params = new URLSearchParams(location.search);
    const id     = params.get('id');
    let sport  = params.get('sport');
    
    Utils.applySportTheme(sport);

    sport = sport === 'multisport' ? 'multisport' : sport

    if (!id) { showError(); return; }

    try {
        // Futebol e multiesporte usam o endpoint enriquecido; carnaval e motorsport usam o item simples.
        const data = EVENT_SPORTS.includes(sport)
            ? await loadEventItem(id, sport)
            : await APIService.fetchEnrichment(id, sport);

        pageState = { data, id, sport };
        drawPage();
        hideLoading();
        showContent();

        // Troca de idioma: os textos são montados em JS, então a página é redesenhada
        document.addEventListener('languagechange', () => { if (pageState) drawPage(); });
    } catch (err) {
        console.error('Erro ao carregar partida:', err);
        showError();
    }
});

// ─── Estado e desenho da página ──────────────────
// Tudo que depende de idioma é gerado aqui; por isso o desenho pode ser repetido (troca de idioma).
let pageState = null;
const EVENT_SPORTS = ['carnaval', 'motor'];

function drawPage() {
    const { data, id, sport } = pageState;
    const ownEvent=!!data.archive_event;
    const isEvent = !ownEvent&&EVENT_SPORTS.includes(sport);

    // Cada categoria tem o seu corpo: partida (colunas + estatísticas) ou evento (carnaval/motorsport)
    document.getElementById('meBody').hidden = isEvent;
    document.getElementById('meEventBody').hidden = !isEvent;

    if(ownEvent){renderOwnEvent(data);attachEditButton(id,sport);}
    else if (isEvent) {
        renderEventPage(data, sport);
    } else {
        renderMatch(data, sport);
        // Botão "Editar dados": só aparece com sessão de administrador (a autorização real é do servidor)
        attachEditButton(id, sport);
    }

    // Botão "Adicionar ao pedido" (módulo de pedidos, request.js) — mesmo item e id usados no modal
    attachRequestButton({ ...data, id: data.id ?? id, sport }, sport);

    updateDocumentTitle(data, sport);
}

function renderOwnEvent(item){
    const esc=Utils.escapeHtml,images=item.media?.image||item.image,hasImages=Array.isArray(images)?images.length>0:!!images;
    document.getElementById('meHero').innerHTML=`<div id="matchStage" class="match-stage${hasImages?'':' match-stage--no-image'}"><div id="image-carousel"></div><div class="score-overlay"><div class="logo-title-header">${item.competition?.logo?`<img class="comp-logo" src="${esc(item.competition.logo)}" alt="">`:''}<h2 id="modalTitle"><div class="section-title modal-title-competition">${esc(item.competition?.name)}</div><div class="modal-title-phase">${esc(item.competition?.phase)}</div></h2></div><div class="event-headline"><div class="event-headline-name">${esc(item.event_name)}</div></div><div class="score-date-row"><span>${esc(Utils.formatMatchDate(item.utcDate))}</span><span>${esc(Utils.matchLocation(item)||LanguageManager.t('cityUnknown'))}</span></div><div class="match-actions"><div class="score-header-buttons match-buttons"></div></div></div></div>`;
    if(hasImages)Elements.renderImages(item,'matches_image/');renderAside(item);Elements.renderObsAndTags(item);Elements.renderArchiveStatus(item);
}

function updateDocumentTitle(match, sport) {
    if(match.archive_event){document.title=`${match.event_name} — Arquivos Dimas`;return;}
    if (EVENT_SPORTS.includes(sport)) { document.title = `${eventTitle(match, sport)} — Arquivos Dimas`; return; }
    const t = key => LanguageManager.t(key);
    const home = t(match.home_team?.name) || '', away = t(match.away_team?.name) || '';
    const { homeGoals, awayGoals } = Utils.parseWinner(match.score?.fullTime?.home, match.score?.fullTime?.away);
    const score = homeGoals !== null && awayGoals !== null ? ` ${homeGoals} × ${awayGoals} ` : ' × ';
    document.title = `${home}${score}${away} — Arquivos Dimas`;
}

// ─── Botão de edição (admin) ─────────────────────
// Fica na linha de ações da capa, junto de "Assistir" e "Adicionar ao pedido" (secundário).
function attachEditButton(id, sport) {
    if (!Auth.adminSession()) return;
    const row = document.querySelector('#meHero .match-buttons');
    if (!row || row.querySelector('.me-edit-link')) return;
    const link = document.createElement('a');
    link.className = 'me-edit-link match-action--ghost';
    link.href = `${CONFIG.MATCHDATA_EDIT_URL}?id=${encodeURIComponent(id)}&sport=${encodeURIComponent(sport)}`;
    link.textContent = LanguageManager.t('editData');
    link.setAttribute('aria-label', LanguageManager.t('editDataLabel'));
    link.target = '_blank';
    link.rel = 'noopener';
    row.appendChild(link);
}

// ─── Botão de pedido (carrinho) ──────────────────
// A linha .match-buttons (.score-header-buttons) já existe na capa; o módulo de pedidos
// anexa o botão nela, ao lado de "Assistir".
function attachRequestButton(item) {
    const overlay = document.querySelector('#meHero .score-overlay');
    if (!overlay || !window.RequestModule) return;
    RequestModule.attachDetailButton(item, overlay);
}

// ─── Arquivo: especificações + armazenamento (compartilhado com os eventos) ───
// Armazenamento: ícone + texto na cor do tema (verde = local, azul = nuvem), sem pílula nem bolinha.
function fileInfo(item) {
    const t = key => LanguageManager.t(key);
    const esc = value => Utils.escapeHtml(value);
    const tech = item.technical_details || {};
    const rows = [
        { label: 'ID',             value: item.public_id ?? item.id },
        { label: t('quality'),     value: tech.video_quality },
        { label: t('audioFormat'), value: tech.audio_format },
        { label: t('bitrate'),     value: (() => { const r = tech.video_bitrate != null && !Utils.isBlank(tech.video_bitrate) ? String(tech.video_bitrate).trim() : ''; if (!r) return ''; const n = parseFloat(r.replace(/,/g, '.').replace(/[^\d.-]/g, '')); return Number.isFinite(n) ? `${Number(n.toFixed(2))} Mbps` : (/mbps/i.test(r) ? r : `${r} Mbps`); })() },
        { label: t('duration'),    value: tech.duration },
        { label: t('fileSize'),    value: Utils.formatSize(tech.file_size) },
    ].filter(r => !Utils.isBlank(r.value))
     .map(r => keyValueRow(esc(r.label), esc(r.value)))
     .join('');

    const places = Elements.storagePlaces(tech);
    return { rows, places };
}

function storageHtml(places) {
    if (!places.length) return '';
    const label = Utils.escapeHtml(LanguageManager.t('storageInfo'));
    return `<span class="match-aside-method-label">${label}</span><span class="match-aside-method-value">${places.join('')}</span>`;
}

// ─── Render principal ────────────────────────────
function renderMatch(match, sport) {
    renderHero(match);
    Elements.renderImages(match, "matches_image/");
    renderAside(match);
    Elements.renderArchiveStatus(match);
    Elements.renderObsAndTags(match);
    Elements.renderLineups(match.home_team, match.away_team);
    Elements.renderStatistics(match);
    Elements.renderPlays(match, match.home_team.tla);
    Elements.renderLastResults(match.last_results, match.home_team?.name, match.away_team?.name);

    if (match.penalties?.length) {
        Elements.renderPenalties(match, match.home_team.tla);
    }
}

// ─── Coluna da direita ───────────────────────────
// Painel único com quatro blocos (transmissão, arbitragem, público e renda, arquivo).
// Usa as linhas rótulo → valor compartilhadas (ui-components); as funções Elements.render*
// continuam como estão porque o modal e watch.html ainda as usam.
function renderAside(match) {
    const t   = key => LanguageManager.t(key);
    const esc = value => Utils.escapeHtml(value);
    const rows = list => list
        .filter(r => !Utils.isBlank(r.value))
        .map(r => keyValueRow(esc(r.label), esc(r.value)))
        .join('');

    const station = match.station || {};

    // Transmissão
    const tv = rows([
        { label: t('broadcaster'), value: station.name },
        { label: t('narration'),   value: station.commentary },
        { label: t('sourceType'),  value: Utils.sourceType(station) },
        { label: t('type'),        value: match.type ? t(match.type) : '' },
    ]);

    // Arquivo: especificações + onde está armazenado
    const { rows: file, places } = fileInfo(match);
    const storage = document.getElementById('meStorage');
    
    storage.innerHTML = storageHtml(places);
    storage.hidden = !places.length;
    const vvcWarningContent = String(match.station?.name||'').toLowerCase().includes("dtv+") ? `<span class="text-warning">${LanguageManager.t('VVCAlert')}</span>` : null;

    const fill = (id, html) => {
        const el = document.getElementById(id);
        el.innerHTML = html;
        el.closest('.match-aside-section').hidden = !html && !(id === 'meTechInfo' && places.length);
    };
    fill('meVVCWarning', vvcWarningContent);
    fill('meTvInfo', tv);
    fill('meTechInfo', file);

    const aside = document.getElementById('meAside');
    aside.hidden = !aside.querySelector('.match-aside-section:not([hidden])');
}

function renderHero(match) {
    const { homeGoals, awayGoals } = Utils.parseWinner(match.score?.fullTime?.home, match.score?.fullTime?.away);
    const hasScore  = homeGoals !== null && awayGoals !== null;

    const compLogo = match.competition?.logo || Utils.competitionLogoUrl(match.competition?.name, match.utcDate);
    const dateStr  = Utils.formatMatchDate(match.utcDate);
    const place = Utils.matchLocation(match) || LanguageManager.t('cityUnknown');

    // Fase vazia (null) não vira texto nem ocupa linha
    const phase = match.competition?.phase ? LanguageManager.translateText(match.competition.phase) : '';

    // Sem imagens, a capa vira só o bloco de texto (altura do conteúdo, sem carrossel nem botão de ocultar)
    const images = match.media?.image ?? match.image;
    const hasImages = Array.isArray(images) ? images.length > 0 : !Utils.isBlank(images);

    // "Assistir" só aparece quando a partida tem vídeo embutido (media.embed_video)
    const watchHref = match.media?.embed_video ? `watch.html?id=${encodeURIComponent(match.id)}` : '';
    const watchButton = watchHref ? `
        <a href="${watchHref}" class="match-action--primary">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
            <span>${LanguageManager.t('watchMatch')}</span>
        </a>` : '';

    // Emissora (mesmo logo e mesmas classes do card) ao lado esquerdo das etiquetas
    const station = match.station || {};
    const stationLogo = station.logo ? `<img src="${station.logo}" alt="${Utils.escapeHtml(station.name || '')}" title="${Utils.escapeHtml(station.name || '')}" class="broadcaster-logo${noFilterLogos.includes(station.logo) ? ' no-filter' : ''}" onerror="this.style.display='none'">` : '';
    const tags = [match.technical_details?.video_quality, match.type, match.technical_details?.duration]
        .filter(t => !Utils.isBlank(t))
        .map(t => `<span class="match-tag">${LanguageManager.t(t)}</span>`).join('');

    document.getElementById('meHero').innerHTML = `
      <div class="match-stage${hasImages ? '' : ' match-stage--no-image'}" id="matchStage">
        <div id="image-carousel"></div>
        ${hasImages ? `<button type="button" class="match-stage-toggle" id="matchStageToggle" aria-pressed="false" aria-label="${LanguageManager.t('hideStageTextLabel')}">
            <svg class="icon-visible" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>
            <svg class="icon-hidden" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.5 10.5 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 4.4-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>
            <span id="matchStageToggleLabel">${LanguageManager.t('hideStageText')}</span>
        </button>` : ''}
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

            <div class="match-actions">
                ${(stationLogo || tags) ? `<div class="match-tags">${stationLogo}${tags}</div>` : ''}
                <div class="score-header-buttons match-buttons">${watchButton}</div>
            </div>
        </div>
      </div>
    `;

    bindStageToggle();
}

// ─── Ver a imagem sem textos nem degradê (a preferência fica salva neste navegador) ───
function bindStageToggle() {
    const stage  = document.getElementById('matchStage');
    const toggle = document.getElementById('matchStageToggle');
    const label  = document.getElementById('matchStageToggleLabel');
    if (!stage || !toggle) return;

    const apply = clean => {
        stage.classList.toggle('is-clean', clean);
        toggle.setAttribute('aria-pressed', String(clean));
        toggle.setAttribute('aria-label', LanguageManager.t(clean ? 'showStageTextLabel' : 'hideStageTextLabel'));
        label.textContent = LanguageManager.t(clean ? 'showStageText' : 'hideStageText');
    };

    let saved = false;
    try { saved = localStorage.getItem('matchStageClean') === '1'; } catch { /* storage indisponível */ }
    apply(saved);

    toggle.addEventListener('click', () => {
        const clean = !stage.classList.contains('is-clean');
        apply(clean);
        try { localStorage.setItem('matchStageClean', clean ? '1' : '0'); } catch { /* storage indisponível */ }
    });
}

// ─── Estado da página ─────────────────────────────
function hideLoading()  { document.getElementById('matchEnrichedLoading').style.display = 'none'; }
function showContent()  { document.getElementById('matchEnrichedContent').style.display = 'block'; }
function showError()    { hideLoading(); document.getElementById('matchEnrichedError').style.display = 'block'; }
