/* ═══════════════════════════════════════════════════════════════
   HomeBrowse — carrosséis da página inicial (times, campeonatos, narradores).
   Busca {HOME_BROWSE_API_BASE}. Campeonatos só mostram a lista salva no admin:
   a seção fica oculta até a resposta, para não reaparecer o HTML antigo.
═══════════════════════════════════════════════════════════════ */
const HomeBrowse = (() => {
    const esc = v => Utils.escapeHtml(v);

    // Mesma marcação dos cartões estáticos de index.html
    function card(kind, item) {
        const overflow = kind === 'commentary';
        const href = `/detail.html?type=${kind}&q=${encodeURIComponent(item.name)}`;
        return `<a href="${esc(href)}" class="browse-badge-card">
            <div class="browse-badge-circle${overflow ? ' circle-overflow' : ''}">
                ${item.image ? `<img src="${esc(item.image)}" class="browse-team-logo${overflow ? ' image-overflow' : ''}" alt="" loading="lazy" onerror="this.style.display='none'">` : ''}
            </div>
            <span class="browse-badge-name">${esc(item.label || item.name)}</span>
        </a>`;
    }

    function fill(listId, kind, items, allowEmpty=false) {
        const list = document.getElementById(listId);
        if (!list || !Array.isArray(items) || (!items.length&&!allowEmpty)) return false;
        if(allowEmpty){const section=list.closest('.browse-sub-section');if(section)section.hidden=!items.length;}
        list.innerHTML = items.map(i => card(kind, i)).join('');
        list.scrollLeft = 0;
        return true;
    }

    async function load() {
        if (typeof CONFIG === 'undefined' || !CONFIG.HOME_BROWSE_API_BASE) return;
        try {
            const res = await fetch(CONFIG.HOME_BROWSE_API_BASE, { headers: { Accept: 'application/json' } });
            if (!res.ok) return;
            const data = await res.json();
            fill('clubsList', 'team', data.teams, true);
            fill('compList', 'competition', data.competitions, true);
            fill('commentList', 'commentary', data.commentary, true);
        } catch { /* mantém o conteúdo estático */ }
    }

    return { load };
})();
