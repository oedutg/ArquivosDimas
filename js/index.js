/* ── render the 3 most recent sync groups ── */
function renderRecentChanges(entries, limit) {
    const groups = entries.slice(0, limit);
    const container = document.getElementById('recentChanges');

    if (groups.length === 0) {
        container.innerHTML = `<div class="status-message">${LanguageManager.t('noChanges')}</div>`;
        return;
    }

    container.innerHTML = groups.map(entry => {
        const s = entry.summary || {};
        const added    = s.added    || 0;
        const modified = s.modified || 0;
        const removed  = s.removed  || 0;

        const pills = [
            added    ? `<span class="pill pill-added">+${added} ${LanguageManager.t('cl_added')}</span>`         : '',
            modified ? `<span class="pill pill-modified">✏ ${modified} ${LanguageManager.t('cl_modified')}</span>` : '',
            removed  ? `<span class="pill pill-removed">−${removed} ${LanguageManager.t('cl_removed')}</span>`   : '',
        ].filter(Boolean).join('');

        const changes = entry.changes || [];
        const MAX_SHOWN = 3;
        const shown    = changes.slice(0, MAX_SHOWN);
        const overflow = changes.length - MAX_SHOWN;

        const itemsHtml = shown.map(c => `
            <div class="cl-group-item">
                <span class="cl-item-desc">${Utils.escapeHtml(c.description || 'ID ' + c.id)}</span>
                <span class="cl-item-badge ${c.action}">${LanguageManager.t('action' + c.action.charAt(0).toUpperCase() + c.action.slice(1))}</span>
            </div>`).join('');

        const overflowHtml = overflow > 0
            ? `<div class="cl-group-overflow">+ ${overflow} ${LanguageManager.t('overflowSuffix')}</div>`
            : '';

        return `
        <div class="cl-group">
            <div class="cl-group-header">
                <div class="cl-group-pills">${pills || '<span class="pill pill-unchanged">0</span>'}</div>
                <span class="cl-group-ts">${Utils.formatDateTime(entry.timestamp)}</span>
            </div>
            <div class="cl-group-items">
                ${itemsHtml}
                ${overflowHtml}
            </div>
        </div>`;
    }).join('');
}

/* ── fetch changelog, no filters, grab latest entries ── */
async function loadRecentChanges() {
    const container = document.getElementById('recentChanges');
    try {
        const page = '1'
        const limit = '5'
        const data = await APIService.fetchChangelog(page, limit);

        renderRecentChanges(data.data || [], limit);
    } catch (err) {
        container.innerHTML = `<div class="status-message">${LanguageManager.t('errorChanges')}</div>`;
        console.error('Changelog fetch error:', err);
    }
}

async function todayDate(data) {
    const [year, month, day] = (data.filters.search).split('-');
    const date = new Date(year, month - 1, day); // mês começa em 0

    const result = date.toLocaleDateString(navigator.language, {
        day: 'numeric',
        month: 'long'
    });

    document.getElementById('today-date').textContent = `${result}`;
}

/* ── Today in History ── */
const TodayInHistory = {
    items: [],

    async load() {
        const container = document.getElementById('todayHistory');
        try {
            const data = await APIService.fetchTodayInHistory();
            todayDate(data)
            this.items = data.data; 
            this.render();
            
        } catch (err) {
            container.innerHTML = `<div class="status-message">${LanguageManager.t('errorChanges')}</div>`;
            console.error('TodayInHistory error:', err);
        }
    },

    _cardHtml(item) {
        const id   = item.id;
        const year = Utils.parseDate(item.date)?.getFullYear() || (item.date || '').slice(0, 4) || '?';

        const gh = item.home_team.goals  ?? '';
        const ga = item.away_team.goals ?? '';
        const homeWinner = gh !== '' && ga !== '' && Number(gh) > Number(ga);
        const awayWinner = gh !== '' && ga !== '' && Number(ga) > Number(gh);
        const scoreHtml  = gh !== '' && ga !== ''
            ? `<span class="tih-score ${homeWinner ? 'winner' : ''}">${gh}</span>
               <span class="tih-score-sep">–</span>
               <span class="tih-score ${awayWinner ? 'winner' : ''}">${ga}</span>`
            : `<span class="tih-score-sep">vs</span>`;

        const comp     = Utils.escapeHtml(item.championship.name || '');
        const fase     = Utils.escapeHtml(item.championship.phase || '');
        const home     = Utils.escapeHtml(item.home_team.name || '?');
        const away     = Utils.escapeHtml(item.away_team.name || '?');
        const homeLogo = item.home_team.logo ? `<img src="${Utils.normalizeLogoUrl(item.home_team.logo)}"  class="tih-team-logo" onerror="this.style.display='none'">` : '';
        const awayLogo = item.away_team.logo ? `<img src="${Utils.normalizeLogoUrl(item.away_team.logo)}" class="tih-team-logo" onerror="this.style.display='none'">` : '';

        const image = Utils.firstImage(item.image);
        return `
        <div class="tih-card${image ? ' has-media' : ''}" onclick="TodayModal.show('${Utils.escapeHtml(id)}', 'football')">
            ${image ? `<span class="tih-card-media" data-src="${Utils.escapeHtml(image)}" aria-hidden="true"></span>` : ''}
            <div class="tih-card-top">
                <span class="tih-card-year">${year}</span>
                <span class="tih-card-comp">${LanguageManager.translateText(comp)}${fase ? ` · ${LanguageManager.translateText(fase)}` : ''}</span>
            </div>
            <div class="tih-card-match">
                <div class="tih-team ${homeWinner ? 'winner' : ''}">
                    ${homeLogo}
                    <span class="tih-team-name">${home}</span>
                </div>
                <div class="tih-card-score">${scoreHtml}</div>
                <div class="tih-team away ${awayWinner ? 'winner' : ''}">
                    ${awayLogo}
                    <span class="tih-team-name">${away}</span>
                </div>
            </div>
        </div>`;
    },

    render() {
        const container  = document.getElementById('todayHistory');
        const pagination = document.getElementById('tihPagination');

        if (this.items.length === 0) {
            container.innerHTML = `<div class="status-message">${LanguageManager.t('noChanges')}</div>`;
            pagination.style.display = 'none';
            return;
        }

        // Renderiza todos os cards — o CSS cuida do scroll snap
        container.innerHTML = `<div class="tih-grid" id="tihGrid">${this.items.map(i => this._cardHtml(i)).join('')}</div>`;

        pagination.style.display = this.items.length > 1 ? 'flex' : 'none';
        this._updateNav();

        // Atualiza indicador de página ao scrollar
        const grid = document.getElementById('tihGrid');
        grid.addEventListener('scroll', () => this._onScroll(), { passive: true });

        // A imagem só é baixada quando o cartão recebe o ponteiro (ou foco)
        const loadMedia = e => {
            const media = e.target.closest?.('.tih-card')?.querySelector('.tih-card-media[data-src]');
            if (!media) return;
            media.style.backgroundImage = `url("${media.dataset.src}")`;
            media.removeAttribute('data-src');
        };
        grid.addEventListener('pointerover', loadMedia);
        grid.addEventListener('focusin', loadMedia);
    },

    // Seta avança/volta pela largura visível do grid (um "viewport" de cards)
    prev() {
        const grid = document.getElementById('tihGrid');
        if (!grid) return;
        grid.scrollBy({ left: -grid.clientWidth, behavior: 'smooth' });
    },

    next() {
        const grid = document.getElementById('tihGrid');
        if (!grid) return;
        grid.scrollBy({ left: grid.clientWidth, behavior: 'smooth' });
    },

    _onScroll() {
        this._updateNav();
        this._updatePageInfo();
    },

    _updateNav() {
        const grid = document.getElementById('tihGrid');
        if (!grid) return;
        const atStart = grid.scrollLeft <= 4;
        const atEnd   = grid.scrollLeft + grid.clientWidth >= grid.scrollWidth - 4;
        document.getElementById('tihPrev').disabled = atStart;
        document.getElementById('tihNext').disabled = atEnd;
    },

    _updatePageInfo() {
        const grid = document.getElementById('tihGrid');
        if (!grid) return;
        // Estima página atual baseado na posição de scroll
        const cardW  = grid.querySelector('.tih-card')?.offsetWidth || 1;
        const gap    = 10;
        const perPage = Math.max(1, Math.round(grid.clientWidth / (cardW + gap)));
        const current = Math.round(grid.scrollLeft / (cardW + gap) / perPage) + 1;
        const total   = Math.ceil(this.items.length / perPage);
    },
};

const TodayModal = {
    show(id, sport) {
        MatchModal.fetchAndShow(id, sport);
    },
    close() {
        document.getElementById('modal').classList.remove('active');
    }
};

/* ── Clubs Browser ── */
const ClubsBrowser = {
    render() {
        const grid = document.getElementById('clubsList');
        if (!grid) return;
        this._updateNav();
        grid.addEventListener('scroll', () => this._updateNav(), { passive: true });
    },

    prev() {
        const grid = document.getElementById('clubsList');
        if (!grid) return;
        grid.scrollBy({ left: -grid.clientWidth, behavior: 'smooth' });
    },

    next() {
        const grid = document.getElementById('clubsList');
        if (!grid) return;
        grid.scrollBy({ left: grid.clientWidth, behavior: 'smooth' });
    },

    _updateNav() {
        const grid = document.getElementById('clubsList');
        if (!grid) return;
        const atStart = grid.scrollLeft <= 4;
        const atEnd   = grid.scrollLeft + grid.clientWidth >= grid.scrollWidth - 4;
        document.getElementById('clubsPrev').disabled = atStart;
        document.getElementById('clubsNext').disabled = atEnd;
    },
};

/* ── Competitions Browser ── */
const CompetitionsBrowser = {
    render() {
        const grid = document.getElementById('compList');
        if (!grid) return;
        this._updateNav();
        grid.addEventListener('scroll', () => this._updateNav(), { passive: true });
    },

    prev() {
        const grid = document.getElementById('compList');
        if (!grid) return;
        grid.scrollBy({ left: -grid.clientWidth, behavior: 'smooth' });
    },

    next() {
        const grid = document.getElementById('compList');
        if (!grid) return;
        grid.scrollBy({ left: grid.clientWidth, behavior: 'smooth' });
    },

    _updateNav() {
        const grid = document.getElementById('compList');
        if (!grid) return;
        const atStart = grid.scrollLeft <= 4;
        const atEnd   = grid.scrollLeft + grid.clientWidth >= grid.scrollWidth - 4;
        document.getElementById('compPrev').disabled = atStart;
        document.getElementById('compNext').disabled = atEnd;
    },
};

/* ── World Cuo Browser ── */
const WorldCuoBrowser = {
    render() {
        const grid = document.getElementById('cupList');
        if (!grid) return;
        this._updateNav();
        grid.addEventListener('scroll', () => this._updateNav(), { passive: true });
    },

    prev() {
        const grid = document.getElementById('cupList');
        if (!grid) return;
        grid.scrollBy({ left: -grid.clientWidth, behavior: 'smooth' });
    },

    next() {
        const grid = document.getElementById('cupList');
        if (!grid) return;
        grid.scrollBy({ left: grid.clientWidth, behavior: 'smooth' });
    },

    _updateNav() {
        const grid = document.getElementById('cupList');
        if (!grid) return;
        const atStart = grid.scrollLeft <= 4;
        const atEnd   = grid.scrollLeft + grid.clientWidth >= grid.scrollWidth - 4;
        document.getElementById('cupPrev').disabled = atStart;
        document.getElementById('cupNext').disabled = atEnd;
    },
};

/* ── Commentors Browser ── */
const CommentorBrowser = {
    render() {
        const grid = document.getElementById('commentList');
        if (!grid) return;
        this._updateNav();
        grid.addEventListener('scroll', () => this._updateNav(), { passive: true });
    },

    prev() {
        const grid = document.getElementById('commentList');
        if (!grid) return;
        grid.scrollBy({ left: -grid.clientWidth, behavior: 'smooth' });
    },

    next() {
        const grid = document.getElementById('commentList');
        if (!grid) return;
        grid.scrollBy({ left: grid.clientWidth, behavior: 'smooth' });
    },

    _updateNav() {
        const grid = document.getElementById('commentList');
        if (!grid) return;
        const atStart = grid.scrollLeft <= 4;
        const atEnd   = grid.scrollLeft + grid.clientWidth >= grid.scrollWidth - 4;
        document.getElementById('commentPrev').disabled = atStart;
        document.getElementById('commentNext').disabled = atEnd;
    },
};

/* ── esmaecido nas bordas dos carrosséis: marca onde ainda há conteúdo para rolar ── */
function watchScrollEdges() {
    document.querySelectorAll('.browse-scroll-list').forEach(list => {
        const mark = () => {
            list.classList.toggle('has-more-start', list.scrollLeft > 4);
            list.classList.toggle('has-more-end', list.scrollLeft + list.clientWidth < list.scrollWidth - 4);
        };
        if (!list.dataset.edges) { list.dataset.edges = '1'; list.addEventListener('scroll', mark, { passive: true }); window.addEventListener('resize', mark); }
        mark();
    });
}

/* ── apply i18n to static elements ── */
function applyI18n() {
    const ids = [
        'sectionChangesTitle', 'seeAllLink',
        'sectionHDTitle', 'sectionDataTitle',
    ];
    ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.textContent = LanguageManager.t(id);
    });
    document.querySelectorAll('.coming-soon-body p').forEach(el => {
        el.textContent = LanguageManager.t('comingSoon');
    });
}

/* ── init ── */
window.addEventListener('DOMContentLoaded', async () => {
    await window._headerPromise;

    // Reage a qualquer troca de idioma disparada pelo LanguageManager
    document.addEventListener('languagechange', () => {
        applyI18n();
        loadRecentChanges();
        TodayInHistory.load();
    });

    document.getElementById('tihPrev').addEventListener('click', () => TodayInHistory.prev());
    document.getElementById('tihNext').addEventListener('click', () => TodayInHistory.next());

    document.getElementById('clubsPrev').addEventListener('click', () => ClubsBrowser.prev());
    document.getElementById('clubsNext').addEventListener('click', () => ClubsBrowser.next());

    document.getElementById('compPrev').addEventListener('click', () => CompetitionsBrowser.prev());
    document.getElementById('compNext').addEventListener('click', () => CompetitionsBrowser.next());

    document.getElementById('cupPrev').addEventListener('click', () => WorldCuoBrowser.prev());
    document.getElementById('cupNext').addEventListener('click', () => WorldCuoBrowser.next());

    document.getElementById('commentPrev').addEventListener('click', () => CommentorBrowser.prev());
    document.getElementById('commentNext').addEventListener('click', () => CommentorBrowser.next());

    applyI18n();
    loadRecentChanges();
    TodayInHistory.load();
    ClubsBrowser.render();
    CompetitionsBrowser.render();
    WorldCuoBrowser.render();
    CommentorBrowser.render();
    // Curadoria feita no admin; substitui as listas estáticas se houver itens cadastrados
    HomeBrowse.load().then(() => { ClubsBrowser._updateNav(); CommentorBrowser._updateNav(); watchScrollEdges(); });
    watchScrollEdges();
});
async function loadOwnRecent(){const el=document.getElementById('ownRecent');if(!el)return;try{const u=new URL(CONFIG.API_URLS.football);u.searchParams.set('max_items','6');const d=await APIService._fetchJson(u);el.replaceChildren(...d.data.map(g=>CardManager.create(g)));if(!d.data.length)el.textContent='Nenhum jogo disponível.';}catch{el.textContent='Não foi possível carregar os jogos.';}}
document.addEventListener('DOMContentLoaded',loadOwnRecent);
