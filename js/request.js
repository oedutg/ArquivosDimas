/**
 * ============================================================
 *  REQUEST MODULE — Arquivos Dimas
 *  Módulo de pedidos (carrinho → login → envio)
 *
 *  COMO REMOVER: apague request.js, request.css e as duas
 *  linhas <link>/<script> correspondentes no HTML.
 *
 *  CORREÇÃO DO HOOK:
 *  Em vez de tentar capturar window.Renderer?.render no momento
 *  do init (que pode ser undefined por corrida de execução),
 *  o módulo escuta o CustomEvent 'matchesRendered' que o
 *  Renderer já despacha ao final de cada render().
 *  Isso elimina qualquer dependência de ordem de carregamento.
 * ============================================================
 */

const RequestModule = (() => {

    // ── Config ────────────────────────────────────────────────
    const CFG = {
        apiBase:        CONFIG.REQUEST_API_BASE,
        googleClientId: CONFIG.GOOGLE_CLIENT_ID,
    };

    // ── Estado ────────────────────────────────────────────────
    let cart   = JSON.parse(localStorage.getItem('sa_cart') || '[]');
    let user   = null;
    if (Auth.site.restore()) {
        user = { ...Auth.site.user, provider: Auth.site.user?.provider || 'google' };
    }
    let _panel = null;

    // ── Persistência ─────────────────────────────────────────
    function saveCart() {
        localStorage.setItem('sa_cart', JSON.stringify(cart));
        _renderBadge();
    }

    // ══════════════════════════════════════════════════════════
    //  API PÚBLICA
    // ══════════════════════════════════════════════════════════
    const API = {
        addItem(match) {
            if (match.available === false) { Utils.showNotification('Fonte indisponível no momento.', 'warning'); return; }
            const sport = _sportOf(match);
            const id    = _requestId(match);
            if (API.isInCart(id, sport)) {
                Utils.showNotification(LanguageManager.t('requestAlreadyInCart'), 'warning');
                return;
            }
            cart.push(_buildItem(match, sport));
            saveCart();
            Utils.showNotification(LanguageManager.t('requestAdded'), 'success');
            _renderCartList();
        },

        removeItem(id, sport) {
            cart = cart.filter(c => !(String(c.id) === String(id) && c.sport === sport));
            saveCart();
            _renderCartList();
        },

        clearCart() {
            cart = [];
            saveCart();
            _renderCartList();
        },

        clearCartEndOrder() {
            cart = [];
            saveCart();
        },

        isInCart(id, sport) {
            // ids chegam como número (API) ou string (dataset do DOM)
            return !!cart.find(c => String(c.id) === String(id) && c.sport === sport);
        },

        openPanel() {
            _ensurePanel();
            _panel.classList.add('om-open');
            // Overlay visível (fallback para browsers sem :has)
            document.getElementById('om-overlay')?.classList.add('om-visible');
            _renderCartList();
        },

        closePanel() {
            _panel?.classList.remove('om-open');
            document.getElementById('om-overlay')?.classList.remove('om-visible');
        },

        // Páginas de detalhe (match.html): botão "Adicionar ao pedido" no container informado.
        // match precisa ter id e sport (ou ser reconhecível por Utils.getItemSport).
        attachDetailButton(match, host) { _injectModalButton(match, host); },

        init()     { _init(); },

        // Exposto para onclick inline no HTML gerado
        openCheckout: null,
        _backToCart:  null,
    };

    // ══════════════════════════════════════════════════════════
    //  CONSTRUÇÃO DO ITEM
    // ══════════════════════════════════════════════════════════
    // Esporte do item (a listagem "all" mistura esportes); o da página é só o fallback.
    function _sportOf(match) {
        return Utils.getItemSport(match, CONFIG?.currentSport || 'football');
    }

    // Um item de listagem com UMA fonte é pedido pelo id dessa fonte — o mesmo id que o
    // modal detalhado usa. Assim card e modal enxergam o mesmo pedido no carrinho.
    function _requestId(match) {
        const sources = Array.isArray(match.sources) ? match.sources : null;
        return (sources && sources.length === 1) ? sources[0].id : match.id;
    }

    // Item com mais de uma fonte não tem botão de pedido no card (o usuário escolhe a fonte antes).
    function _hasMultipleSources(match) {
        return Array.isArray(match?.sources) && match.sources.length > 1;
    }

    // Placar: a listagem traz home_team.goals; o detalhe (modal) traz score.fullTime.
    function _scoreOf(match) {
        const pick = (...vals) => vals.find(v => v !== undefined && v !== null && v !== '');
        const home = pick(match.home_team?.goals, match.score?.fullTime?.home, match.score?.home, match.home_team?.score);
        const away = pick(match.away_team?.goals, match.score?.fullTime?.away, match.score?.away, match.away_team?.score);
        return { home, away, has: home !== undefined && away !== undefined };
    }

    function _buildItem(match, sport) {
        const itemId = _requestId(match);
        if(match.archive_event)return {id:itemId,sport,label:match.event_name,date:Utils.formatMatchDate(match.utcDate),meta:[match.competition?.name,match.competition?.phase].filter(Boolean).join(' · '),station:match.station?.name||''};
        if (sport === 'motor') {
            return {
                id:    itemId,
                sport,
                label: `${match.competition?.name} · ${match.competition?.phase}`,
                date:  Utils.formatMotorDateRange?.(match.start_date, match.end_date) || '',
                meta:  `${(match.events || []).length} ${LanguageManager.t('requestEvents')}`,
            };
        }
        if (sport === 'carnaval') {
            return {
                id:    itemId,
                sport,
                label: `${match.samba_school?.name} · ${match.samba_school?.plot}`.trim(),
                date:  Utils.formatMatchDate?.(match.date) || match.date || '',
                meta:  `${match.championship?.city} · ${match.championship?.division}`,
                station: `${match.station?.name || ''}`,
            };
        }
        
        const home  = match.home_team?.name  || '?';
        const away  = match.away_team?.name  || '?';
        const sc    = _scoreOf(match);
        const score = sc.has ? ` ${Utils.parseGoals(sc.home)} x ${Utils.parseGoals(sc.away)}` : ' x ';
        const tv    = match.station?.name || '';

        return {
            id:    itemId,
            sport,
            label: `${home} ${score} ${away}`,
            date:  Utils.formatMatchDate?.(match.utcDate) || match.utcDate || '',
            meta:  `${match.competition?.name || ''} ${match.competition?.phase ? '· ' + match.competition?.phase : ''}`.trim(),
            station: tv,
        };
    }

    // ══════════════════════════════════════════════════════════
    //  FAB + BADGE
    // ══════════════════════════════════════════════════════════
    function _renderBadge() {
        const navBadge = document.getElementById('nav-cart-badge');
        if (navBadge) { navBadge.textContent = cart.length; navBadge.hidden = !cart.length; }
        const btn = document.getElementById('om-cart-btn');
        if (!btn) return;
        const count = cart.length;
        const badge = btn.querySelector('.om-badge');
        badge.textContent       = count;
        badge.style.display     = count ? 'flex' : 'none';
    }

    function _injectCartButton() {
        if (document.getElementById('om-cart-btn')) return;
        document.body.classList.add('has-cart-fab');
        const btn = document.createElement('button');
        btn.id        = 'om-cart-btn';
        btn.className = 'om-cart-fab';
        btn.setAttribute('data-i18n-title', 'requestCartTitle');
        btn.title     = LanguageManager.t('requestCartTitle');
        btn.innerHTML = `
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <circle cx="9"  cy="21" r="1"/>
                <circle cx="20" cy="21" r="1"/>
                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>
            </svg>
            <span class="om-badge" style="display:none" aria-live="polite">0</span>
        `;
        btn.addEventListener('click', () => API.openPanel());
        document.body.appendChild(btn);
        _mountNavCart();
        _renderBadge();
    }

    // Carrinho na barra inferior (mobile): inserido aqui, como o botão flutuante,
    // então só existe nas páginas que carregam este módulo. A barra pode montar depois do módulo.
    function _mountNavCart() {
        const nav = document.querySelector('.bottom-nav');
        if (!nav || document.getElementById('nav-cart')) return;
        const item = document.createElement('button');
        item.type = 'button';
        item.id = 'nav-cart';
        item.className = 'bottom-nav-item bottom-nav-cart';
        item.dataset.nav = 'cart';
        item.innerHTML = `
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="20" r="1.2"/><circle cx="18" cy="20" r="1.2"/><path d="M2.5 3.5h3l2.4 11.2a1.8 1.8 0 0 0 1.8 1.4h8.1a1.8 1.8 0 0 0 1.8-1.4L21 7H6.2"/></svg>
            <span class="bottom-nav-badge" id="nav-cart-badge" hidden>0</span>
            <span data-i18n="navCart">${LanguageManager.t('navCart')}</span>`;
        item.addEventListener('click', () => API.openPanel());
        // Lado direito, antes do último item (Meus pedidos)
        const side = nav.querySelector('.bottom-nav-side--end');
        side.insertBefore(item, side.lastElementChild);
        _renderBadge();
    }
    document.addEventListener('bottomnavmounted', _mountNavCart);

    // ══════════════════════════════════════════════════════════
    //  PAINEL LATERAL
    // ══════════════════════════════════════════════════════════
    function _ensurePanel() {
        if (_panel) return;

        _panel = document.createElement('div');
        _panel.id        = 'om-panel';
        _panel.className = 'om-panel';
        _panel.setAttribute('role', 'dialog');
        _panel.setAttribute('aria-modal', 'true');
        _panel.innerHTML = `
            <div class="om-panel-header">
                <h3 data-i18n="requestCart">${LanguageManager.t('requestCart')}</h3>
                <button class="btn close-btn" id="om-panel-close" aria-label="${LanguageManager.t('requestClose')}">×</button>
            </div>
            <div class="om-panel-body"  id="om-panel-body"></div>
            <div class="om-panel-footer" id="om-panel-footer"></div>
        `;
        document.body.appendChild(_panel);

        const overlay = document.createElement('div');
        overlay.id        = 'om-overlay';
        overlay.className = 'om-overlay';
        overlay.setAttribute('aria-hidden', 'true');
        overlay.addEventListener('click', () => API.closePanel());
        document.body.appendChild(overlay);

        document.getElementById('om-panel-close')
            .addEventListener('click', () => API.closePanel());
    }

    // ══════════════════════════════════════════════════════════
    //  RENDER — LISTA DO CARRINHO
    // ══════════════════════════════════════════════════════════
    function _renderCartList() {
        const body   = document.getElementById('om-panel-body');
        const footer = document.getElementById('om-panel-footer');
        if (!body || !footer) return;

        if (cart.length === 0) {
            body.innerHTML = `
                <div class="om-empty">
                    <p data-i18n="requestListEmpty">${LanguageManager.t('requestListEmpty')}</p>
                    <p class="om-hint" data-i18n="requestListHint">${LanguageManager.t('requestListHint')}</p>
                </div>`;
            footer.innerHTML = '';
            return;
        }

        body.innerHTML = `
            <ul class="om-list" role="list">
                ${cart.map(item => `
                    <li class="om-item" data-id="${item.id}" data-sport="${item.sport}">
                        <div class="om-item-info">
                            <span class="om-item-meta">${_esc(item.meta)}</span>
                            <span class="om-item-label">${_esc(item.label)}</span>
                            <span class="om-item-date">ID: ${_esc(item.id)} - ${_esc(item.date)} - ${_esc(item.station)}</span>
                        </div>
                        <button class="om-remove-btn"
                            title="${LanguageManager.t('requestRemove')}"
                            aria-label="${LanguageManager.t('requestRemove')}: ${_esc(item.label)}"
                            onclick="RequestModule.removeItem('${item.id}','${item.sport}')">✕</button>
                    </li>
                `).join('')}
            </ul>`;

        footer.innerHTML = `
            <div class="om-footer-top">
                <a href="my-requests.html" class="om-my-requests-link">
                    <span data-i18n="requestMyRequests">${LanguageManager.t('requestMyRequests')}</span>
                </a>
            </div>
            <div class="om-footer-info">
                ${cart.length} <span data-i18n="requestItemsSelected">${LanguageManager.t('requestItemsSelected')}</span>
            </div>
            <div class="om-footer-actions">
                <button class="action-btn btn-ghost"
                    data-i18n="requestClear"
                    onclick="RequestModule.clearCart()">${LanguageManager.t('requestClear')}</button>
                <button class="action-btn btn-primary"
                    onclick="RequestModule.openCheckout()">
                    <span data-i18n="requestSubmit">${LanguageManager.t('requestSubmit')}</span> →
                </button>
            </div>`;
    }

    // ══════════════════════════════════════════════════════════
    //  CHECKOUT — STEP 1: LOGIN
    // ══════════════════════════════════════════════════════════
    API.openCheckout = function () {
        if (cart.length === 0) {
            Utils.showNotification(LanguageManager.t('requestCartEmpty'), 'warning');
            return;
        }
        if (user) { _renderContactStep(); return; }
        _renderLoginStep();
    };

    function _renderLoginStep() {
        const body   = document.getElementById('om-panel-body');
        const footer = document.getElementById('om-panel-footer');

        body.innerHTML = `
            <div class="om-step">
                <div class="om-step-title">
                    1 / 2 — <span data-i18n="requestStepLogin">${LanguageManager.t('requestStepLogin')}</span>
                </div>
                <p class="om-step-desc" data-i18n="requestLoginDesc">${LanguageManager.t('requestLoginDesc')}</p>
                <div class="om-oauth-buttons">
                    <button class="om-oauth-btn om-google" id="om-login-google">
                        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.08 17.74 9.5 24 9.5z"/>
                            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.29-8.16 2.29-6.26 0-11.57-3.59-13.46-8.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
                        </svg>
                        <span data-i18n="requestLoginGoogle">${LanguageManager.t('requestLoginGoogle')}</span>
                    </button>
                </div>
            </div>`;

        footer.innerHTML = `
            <button class="action-btn btn-ghost"
                data-i18n="requestBack"
                onclick="RequestModule._backToCart()">← ${LanguageManager.t('requestBack')}</button>`;

        document.getElementById('om-login-google')
            .addEventListener('click', () => _loginGoogle());
        void _loginGoogle();
    }

    // ══════════════════════════════════════════════════════════
    //  CHECKOUT — STEP 2: CONTATO
    // ══════════════════════════════════════════════════════════
    function _renderContactStep() {
        const body   = document.getElementById('om-panel-body');
        const footer = document.getElementById('om-panel-footer');

        body.innerHTML = `
            <div class="om-step">
                <div class="om-step-title">
                    2 / 2 — <span data-i18n="requestStepContact">${LanguageManager.t('requestStepContact')}</span>
                </div>
                <div class="om-user-info">
                    <img src="${_esc(user.picture || '')}" class="om-avatar"
                         alt="${_esc(user.name)}"
                         onerror="this.style.display='none'">
                    <div>
                        <strong>${_esc(user.name)}</strong>
                        <small>${_esc(user.email)}</small>
                    </div>
                </div>
                <p class="om-step-desc" data-i18n="requestContactDesc">${LanguageManager.t('requestContactDesc')}</p>

                <div class="om-contact-selector" role="group" aria-label="${LanguageManager.t('requestContactChannel')}">
                    <label class="om-contact-opt" data-channel="email">
                        <input type="radio" name="om-channel" value="email">E-mail
                    </label>
                    <label class="om-contact-opt" data-channel="whatsapp">
                        <input type="radio" name="om-channel" value="whatsapp">WhatsApp
                    </label>
                    <label class="om-contact-opt" data-channel="telegram">
                        <input type="radio" name="om-channel" value="telegram">Telegram
                    </label>
                    <label class="om-contact-opt" data-channel="bluesky">
                        <input type="radio" name="om-channel" value="bluesky">Bluesky
                    </label>
                    <label class="om-contact-opt" data-channel="x">
                        <input type="radio" name="om-channel" value="x">𝕏
                    </label>
                </div>

                <div id="om-contact-input-wrap" class="om-contact-input-wrap" style="display:none">
                    <label id="om-contact-label" for="om-contact-value">${LanguageManager.t('requestContactLabel')}</label>
                    <input id="om-contact-value" class="om-input" type="text" placeholder="">
                </div>
                <div class="om-contact-input-wrap">
                    <label for="om-notes" data-i18n="requestNotesLabel">${LanguageManager.t('requestNotesLabel')}</label>
                    <textarea id="om-notes" class="om-input om-textarea"
                        data-i18n-placeholder="requestNotesPlaceholder"
                        placeholder="${LanguageManager.t('requestNotesPlaceholder')}"></textarea>
                </div>
            </div>`;

        footer.innerHTML = `
            <div class="om-footer-actions">
                <button class="action-btn btn-ghost"
                    data-i18n="requestBack"
                    onclick="RequestModule._backToCart()">← ${LanguageManager.t('requestBack')}</button>
                <button class="action-btn btn-primary" id="om-submit-btn">
                    <span data-i18n="requestSend">${LanguageManager.t('requestSend')}</span>
                </button>
            </div>`;

        // Selecionar canal
        body.querySelectorAll('input[name="om-channel"]').forEach(radio => {
            radio.addEventListener('change', () => {
                body.querySelectorAll('.om-contact-opt').forEach(el => el.classList.remove('selected'));
                radio.closest('.om-contact-opt').classList.add('selected');
                _updateContactInput(radio.value);
            });
        });

        // E-mail selecionado por padrão
        const emailRadio = body.querySelector('input[value="email"]');
        if (emailRadio) { emailRadio.checked = true; emailRadio.dispatchEvent(new Event('change')); }

        document.getElementById('om-submit-btn')
            .addEventListener('click', _submitRequest);
    }

    function _updateContactInput(channel) {
        const wrap  = document.getElementById('om-contact-input-wrap');
        const label = document.getElementById('om-contact-label');
        const input = document.getElementById('om-contact-value');
        wrap.style.display = 'block';

        const cfg = {
            email:    { labelKey: 'requestContactEmail',     placeholder: 'nome@exemplo.com',       type: 'email' },
            whatsapp: { labelKey: 'requestContactWhatsApp',  placeholder: '+55 11 99999-9999',       type: 'tel'   },
            telegram: { labelKey: 'requestContactTelegram',  placeholder: '@usuario',                type: 'text'  },
            bluesky:  { labelKey: 'requestContactBluesky',   placeholder: '@usuario.bsky.social',    type: 'text'  },
            x:        { labelKey: 'requestContactX',         placeholder: '@usuario',                type: 'text'  },
        };
        const c = cfg[channel] || cfg.email;
        label.textContent = LanguageManager.t(c.labelKey);
        input.placeholder = c.placeholder;
        input.type        = c.type;
        input.value       = (channel === 'email' && user?.email) ? user.email : '';
    }

    // ══════════════════════════════════════════════════════════
    //  ENVIO DO PEDIDO
    // ══════════════════════════════════════════════════════════
    async function _submitRequest() {
        const channel = document.querySelector('input[name="om-channel"]:checked')?.value;
        const contact = document.getElementById('om-contact-value')?.value?.trim();
        const notes   = document.getElementById('om-notes')?.value?.trim();

        if (!channel || !contact) {
            Utils.showNotification(LanguageManager.t('requestFillContact'), 'warning');
            return;
        }

        const btn = document.getElementById('om-submit-btn');
        btn.disabled    = true;
        btn.textContent = LanguageManager.t('requestSending');
        _setBusy(true);

        try {
            const res = await Auth.site.fetch(`${CFG.apiBase}/orders`, {
                method:  'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contact: { channel, value: contact },
                    lang: LanguageManager.currentLang || document.documentElement.lang || 'en',
                    items:   cart,
                    notes:   notes || '',
                }),
            });

            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            _setBusy(false);
            API.clearCartEndOrder();
            if (data.checkoutAvailable === true) {
                window.location.assign('request-detail.html?id=' + encodeURIComponent(data.orderId));
                return;
            }
            _renderSuccessStep(data.orderId, data.linksAvailable === true);
        } catch (err) {
            _setBusy(false);
            Utils.showNotification(`${LanguageManager.t('requestError')}: ${err.message}`, 'error');
            btn.disabled    = false;
            btn.textContent = `${LanguageManager.t('requestSend')}`;
        }
    }

    // Enquanto o pedido é enviado: camada de progresso sobre o painel, botões travados
    function _setBusy(busy) {
        if (!_panel) return;
        _panel.classList.toggle('om-busy', busy);
        _panel.setAttribute('aria-busy', String(busy));
        _panel.querySelector('.om-busy-layer')?.remove();
        if (!busy) return;
        _panel.querySelectorAll('.om-panel-footer button').forEach(b => { b.disabled = true; });
        const layer = document.createElement('div');
        layer.className = 'om-busy-layer';
        layer.setAttribute('role', 'status');
        layer.innerHTML = `
            <span class="om-spinner" aria-hidden="true"></span>
            <strong>${_esc(LanguageManager.t('requestProcessingTitle'))}</strong>
            <span>${_esc(LanguageManager.t('requestProcessingHint'))}</span>`;
        _panel.querySelector('.om-panel-body').appendChild(layer);
    }

    function _renderSuccessStep(requestId, linksAvailable = false) {
        const body   = document.getElementById('om-panel-body');
        const footer = document.getElementById('om-panel-footer');
        if (linksAvailable) {
            // Os arquivos já estavam disponíveis: o pedido foi liberado automaticamente
            body.innerHTML = `
                <div class="om-step om-success om-success--auto">
                    <span class="om-success-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>
                    <h3 data-i18n="requestAutoTitle">${LanguageManager.t('requestAutoTitle')}</h3>
                    <p>${LanguageManager.t('requestSuccessId')} <strong>#${_esc(String(requestId))}</strong></p>
                    <p class="om-hint" data-i18n="requestAutoHint">${LanguageManager.t('requestAutoHint')}</p>
                </div>`;
            footer.innerHTML = `
                <div class="om-footer-actions">
                    <button class="action-btn btn-ghost" data-i18n="requestClose"
                        onclick="RequestModule.closePanel()">${LanguageManager.t('requestClose')}</button>
                    <a class="action-btn btn-primary" href="request-detail.html?id=${encodeURIComponent(requestId)}"
                        data-i18n="requestOpenOrder">${LanguageManager.t('requestOpenOrder')}</a>
                </div>`;
            return;
        }
        body.innerHTML = `
            <div class="om-step om-success">
                <h3 data-i18n="requestSuccessTitle">${LanguageManager.t('requestSuccessTitle')}</h3>
                <p>${LanguageManager.t('requestSuccessId')} <strong>#${_esc(String(requestId))}</strong></p>
                <p class="om-hint" data-i18n="requestSuccessHint">${LanguageManager.t('requestSuccessHint')}</p>
            </div>`;
        footer.innerHTML = `
            <button class="action-btn btn-primary"
                data-i18n="requestClose"
                onclick="RequestModule.closePanel()">${LanguageManager.t('requestClose')}</button>`;
    }

    API._backToCart = function () { _renderCartList(); };

    // ══════════════════════════════════════════════════════════
    //  OAUTH — Google
    // ══════════════════════════════════════════════════════════
    async function _loginGoogle() {
        await Auth.site.login({
            onSuccess: profile => {
                user = { ...profile, provider: profile.provider || 'google' };
                _renderContactStep();
            },
            onError: message => Utils.showNotification(message || 'Erro ao autenticar com Google', 'error'),
        });
    }

    // Localiza o item da listagem a partir do data-match-id do card
    // (id do grupo OU id da fonte, quando o card tem uma única fonte).
    function _findListItem(id) {
        const list = AppState?.matches || [];
        return list.find(m => String(m.id) === String(id))
            || list.find(m => Array.isArray(m.sources) && m.sources.some(s => String(s.id) === String(id)));
    }

    function _cardButtonLabel(inCart) {
        return LanguageManager.t(inCart ? 'requestAdded' : 'requestAddBtn');
    }

    function _injectRequestButtons() {
        document.querySelectorAll('.match-card[data-match-id]').forEach(card => {
            const match = _findListItem(card.dataset.matchId);
            const stale = card.querySelector('.om-add-btn');

            // Cards com mais de uma fonte não têm botão: o pedido é feito no modal, depois de escolher a fonte.
            if (!match || match.available === false || _hasMultipleSources(match)) { stale?.remove(); return; }
            if (stale) return; // já injetado

            const sport  = _sportOf(match);
            const id     = _requestId(match);
            const inCart = API.isInCart(id, sport);

            const btn = document.createElement('button');
            btn.type      = 'button';
            btn.className = `om-add-btn${inCart ? ' om-added' : ''}`;
            btn.title     = inCart ? LanguageManager.t('requestAlreadyAdded') : LanguageManager.t('requestAddBtn');
            btn.setAttribute('aria-label', btn.title);
            btn.textContent = _cardButtonLabel(inCart);

            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (API.isInCart(id, sport)) {
                    Utils.showNotification(LanguageManager.t('requestAlreadyInCart'), 'info');
                    return;
                }
                API.addItem(match);
                btn.textContent = _cardButtonLabel(true);
                btn.title       = LanguageManager.t('requestAlreadyAdded');
                btn.classList.add('om-added');
            });

            card.appendChild(btn);
        });
    }

    // host: elemento que recebe a linha de botões (#modalScore no modal; o hero nas páginas de detalhe)
    function _injectModalButton(match, host) {
        const scoreEl = host || document.getElementById('modalScore');
        if (!scoreEl) return;
        if (match.available === false || (match.id === match.game_id && _hasMultipleSources(match))) { document.getElementById('modalAddBtnWrap')?.remove(); return; }

        const sport = _sportOf(match);

        // Reaproveita/cria o mesmo container usado por "Statistics" e "Assistir jogo"
        let buttonsRow = scoreEl.querySelector('.score-header-buttons');
        if (!buttonsRow) {
            buttonsRow = document.createElement('div');
            buttonsRow.className = 'score-header-buttons';
            scoreEl.appendChild(buttonsRow);
        }

        let wrap = document.getElementById('modalAddBtnWrap');
        if (!wrap) {
            wrap = document.createElement('div');
            wrap.className = 'score-button-container';
            wrap.id = 'modalAddBtnWrap';
            wrap.innerHTML = `<button id="modalAddBtn" class="score-button modal-add-btn"><span></span></button>`;
            buttonsRow.appendChild(wrap);
        } else if (wrap.parentElement !== buttonsRow) {
            // modal foi trocado (novo match.show()) — reanexa no container atual
            buttonsRow.appendChild(wrap);
        }

        const btn = document.getElementById('modalAddBtn');
        _updateModalButtonState(btn, match, sport);

        btn.onclick = () => {
            if (API.isInCart(_requestId(match), sport)) {
                Utils.showNotification(LanguageManager.t('requestAlreadyInCart'), 'info');
                return;
            }
            API.addItem(match);
            _updateModalButtonState(btn, match, sport);
        };
    }

    function _updateModalButtonState(btn, match, sport) {
        const inCart = API.isInCart(_requestId(match), sport);
        const label  = inCart ? LanguageManager.t('requestAlreadyAdded') : LanguageManager.t('requestAddBtnText');
        btn.querySelector('span').textContent = label;
        btn.title = label;
        btn.classList.toggle('om-added', inCart);
    }

    // Modal único: injeta o botão de pedido depois que o adaptador da categoria montou o conteúdo
    function _patchModal() {
        if (typeof MatchModal !== 'undefined' && !MatchModal._rmPatched) {
            const origShow = MatchModal.show.bind(MatchModal);
            MatchModal.show = function (item, sportOverride) {
                origShow(item, sportOverride);
                _injectModalButton(item);
            };
            MatchModal._rmPatched = true;
        }
    }

    // ══════════════════════════════════════════════════════════
    //  INIT
    // ══════════════════════════════════════════════════════════
    function _init() {
        _injectCartButton();
        _ensurePanel();
        _loadOAuthScripts();

        // ── HOOK PRINCIPAL ────────────────────────────────────
        // Escuta 'matchesRendered' (disparado por Renderer.render)
        // ao invés de monkey-patchar Renderer.render, que pode
        // estar undefined no momento em que _init() executa.
        document.addEventListener('matchesRendered', () => {
            _patchModal();
            _injectRequestButtons(); // injeta nos cards já no DOM
        });

        // Garante patch assim que os managers existirem
        // (útil se DOMContentLoaded já disparou antes do evento)
        _patchModal();

        // ESC fecha o painel
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') API.closePanel();
        });

        console.info('[RequestModule] iniciado');
    }

    function _loadOAuthScripts() {
        if (!document.querySelector('script[src*="accounts.google.com"]')) {
            const s = document.createElement('script');
            s.src = 'https://accounts.google.com/gsi/client';
            s.async = true;
            document.head.appendChild(s);
        }

    }

    // ── Utilitários ───────────────────────────────────────────
    function _esc(str) {
        return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    }

    return API;
})();

// ── Exposição global ──────────────────────────────────────────
window.RequestModule = RequestModule;

// ── Auto-init ─────────────────────────────────────────────────
// Aguarda DOMContentLoaded para garantir que managers.js já
// foi avaliado pelo parser, porém sem depender de App.init().
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => RequestModule.init());
} else {
    RequestModule.init();
}


