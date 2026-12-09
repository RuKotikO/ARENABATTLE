document.addEventListener('DOMContentLoaded', () => {
    let currentUser = null;
    let currentTournamentId = null;
    let lastCreatedPayload = null;
    let lastFinishedData = null;
    let authMode = 'login';
    let isVoting = false;
    let achFilter = 'all';
    let lastServerStats = { total_tournaments: 0, completed_tournaments: 0, total_votes: 0, has_16_bracket: false };

    const TIER_CONFIG = {
        player: {
            label: '🎮 ИГРОК',
            badgeClass: 'tier-player',
            winAnim: 'fx-win-player',
            loseAnim: 'fx-lose',
            sparkCount: 14,
            waves: 0,
            shakeArena: false
        },
        pro: {
            label: '⚡ PRO',
            badgeClass: 'tier-pro',
            winAnim: 'fx-win-pro',
            loseAnim: 'fx-lose',
            sparkCount: 28,
            waves: 1,
            shakeArena: false
        },
        batya: {
            label: '👑 БАТЯ',
            badgeClass: 'tier-batya',
            winAnim: 'fx-win-batya',
            loseAnim: 'fx-lose-batya',
            sparkCount: 48,
            waves: 2,
            shakeArena: true
        }
    };

    window.syncProgressToDB = async function (progressObj) {
        if (!currentUser) return;
        await fetch('api.php?action=sync_stats', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ progress: progressObj })
        });
    };
    const toastBox = document.createElement('div');
    toastBox.className = 'ach-toast-container';
    document.body.appendChild(toastBox);

    function showAchievementToast(ach) {
        const toast = document.createElement('div');
        toast.className = 'ach-toast';
        toast.innerHTML = `
            <div style="font-size: 1.8rem;">${ach.icon}</div>
            <div>
                <div style="font-size: 0.7rem; font-weight: 800; color: var(--yellow); text-transform: uppercase;">Достижение открыто!</div>
                <div style="font-size: 0.95rem; font-weight: 900;">${ach.title}</div>
                <div style="font-size: 0.75rem; color: var(--text-gray);">${ach.desc}</div>
            </div>
        `;
        toastBox.appendChild(toast);
        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transition = 'opacity 0.4s';
            setTimeout(() => toast.remove(), 400);
        }, 3500);
    }

    function evaluateAchievements() {
        if (!currentUser || !window.ACHIEVEMENTS_LIST || !window.USER_PROGRESS) return;
        const prog = window.USER_PROGRESS;
        if (!Array.isArray(prog.unlocked_ids)) prog.unlocked_ids = [];

        let unlockedCount = prog.unlocked_ids.length;
        let newlyUnlocked = false;

        window.ACHIEVEMENTS_LIST.forEach(ach => {
            if (!prog.unlocked_ids.includes(ach.id)) {
                if (ach.check(lastServerStats, prog, unlockedCount)) {
                    prog.unlocked_ids.push(ach.id);
                    unlockedCount++;
                    newlyUnlocked = true;
                    showAchievementToast(ach);
                }
            }
        });

        if (newlyUnlocked) {
            window.syncProgressToDB(prog);
        }
    }

    window.triggerAchievementCheck = evaluateAchievements;

    const screens = {
        create: document.getElementById('screen-create'),
        battle: document.getElementById('screen-battle'),
        winner: document.getElementById('screen-winner'),
        history: document.getElementById('screen-history')
    };

    const presets = {
        movies: {
            title: "Лучший фильм всех времен",
            items: ["Интерстеллар", "Начало", "Бойцовский клуб", "Матрица", "Властелин колец", "Побег из Шоушенка", "Криминальное чтиво", "Темный рыцарь"]
        },
        games: {
            title: "Игра десятилетия",
            items: ["Ведьмак 3: Дикая Охота", "Red Dead Redemption 2", "Cyberpunk 2077", "GTA V", "Skyrim", "The Last of Us", "Half-Life 2", "Elden Ring"]
        },
        music: {
            title: "Легенда рок-сцены",
            items: ["Queen", "Nirvana", "Linkin Park", "Metallica"]
        },
        mega16: {
            title: "Битва IT-технологий (16)",
            items: ["PHP 8", "Python", "JavaScript", "TypeScript", "Go", "Rust", "C#", "Java", "C++", "Kotlin", "Swift", "SQLite", "PostgreSQL", "Docker", "Linux", "Git"]
        }
    };

    function showScreen(name) {
        Object.values(screens).forEach(el => el.classList.add('hidden'));
        screens[name].classList.remove('hidden');
    }

    function showError(msg) {
        const box = document.getElementById('error-box');
        if (!msg) {
            box.classList.add('hidden');
            return;
        }
        box.textContent = '⚠️ ' + msg;
        box.classList.remove('hidden');
    }
    function applyTierTheme(tier) {
        const rematchBtn = document.getElementById('rematch-btn');
        const exportBtn = document.getElementById('export-btn');
        const coinflipBtn = document.getElementById('coinflip-btn');
        const undoBtn = document.getElementById('undo-btn');

        if (!tier || !TIER_CONFIG[tier]) {
            rematchBtn.classList.add('hidden');
            exportBtn.classList.add('hidden');
            coinflipBtn.classList.add('hidden');
            undoBtn.classList.add('hidden');
            return;
        }

        const cfg = TIER_CONFIG[tier];
        const badge = document.getElementById('nav-tier-badge');
        badge.textContent = cfg.label;
        badge.className = `tier-badge ${cfg.badgeClass}`;
        document.getElementById('fx-status-badge').textContent = `FX: ${cfg.label}`;

        const isProOrBatya = ['pro', 'batya'].includes(tier);
        rematchBtn.classList.toggle('hidden', !isProOrBatya);
        coinflipBtn.classList.toggle('hidden', !isProOrBatya);
        exportBtn.classList.toggle('hidden', tier !== 'batya');
        undoBtn.classList.toggle('hidden', tier !== 'batya');
    }

    function updateAuthUI() {
        const authBtn = document.getElementById('nav-auth-btn');
        const userBox = document.getElementById('nav-user-box');
        const guestBanner = document.getElementById('guest-banner');
        const fxBadge = document.getElementById('fx-status-badge');

        if (currentUser) {
            authBtn.classList.add('hidden');
            userBox.classList.remove('hidden');
            guestBanner.classList.add('hidden');
            fxBadge.classList.remove('hidden');
            document.getElementById('nav-username').textContent = currentUser.username;
            applyTierTheme(currentUser.tier || 'player');
            evaluateAchievements();
        } else {
            authBtn.classList.remove('hidden');
            userBox.classList.add('hidden');
            guestBanner.classList.remove('hidden');
            fxBadge.classList.add('hidden');
            applyTierTheme(null);
        }
    }

    async function fetchProfile() {
        const res = await fetch('api.php?action=me');
        const data = await res.json();
        currentUser = data.user;
        if (data.stats) lastServerStats = data.stats;
        if (window.loadUserProgressFromServer) {
            window.loadUserProgressFromServer(data.progress);
        }
        updateAuthUI();
        return data;
    }

    function triggerTierEffects(x, y) {
        if (!currentUser) return;
        const tier = currentUser.tier || 'player';
        const cfg = TIER_CONFIG[tier];

        for (let w = 0; w < cfg.waves; w++) {
            setTimeout(() => {
                const wave = document.createElement('div');
                wave.className = 'shockwave-ring';
                wave.style.left = `${x}px`;
                wave.style.top = `${y}px`;
                if (w === 1) wave.style.borderColor = '#ffffff';
                document.body.appendChild(wave);
                setTimeout(() => wave.remove(), 650);
            }, w * 110);
        }

        for (let i = 0; i < cfg.sparkCount; i++) {
            const spark = document.createElement('div');
            spark.className = 'spark-particle';
            spark.style.left = `${x}px`;
            spark.style.top = `${y}px`;
            spark.style.background = i % 3 === 0 ? '#ffffff' : 'var(--yellow)';

            if (tier === 'pro') {
                spark.style.width = '14px';
                spark.style.height = '3px';
            } else if (tier === 'batya') {
                spark.style.width = i % 2 === 0 ? '11px' : '6px';
                spark.style.height = i % 2 === 0 ? '11px' : '6px';
                if (i % 2 === 0) spark.style.borderRadius = '50%';
            }

            const angle = Math.random() * Math.PI * 2;
            const dist = 60 + Math.random() * 140;
            spark.style.setProperty('--tx', `${Math.cos(angle) * dist}px`);
            spark.style.setProperty('--ty', `${Math.sin(angle) * dist}px`);
            document.body.appendChild(spark);
            setTimeout(() => spark.remove(), 700);
        }
    }
    function renderTournament(data) {
        currentTournamentId = data.id;
        lastFinishedData = data;
        const state = data.state;

        const url = new URL(window.location);
        url.searchParams.set('id', data.id);
        window.history.replaceState({}, '', url);

        if (state.champion) {
            document.getElementById('winner-subtitle').textContent = `Чемпион турнира «${data.title}»`;
            document.getElementById('champion-name').textContent = state.champion;
            renderBracket(state.rounds_tree);
            showScreen('winner');

            if (currentUser) {
                triggerTierEffects(window.innerWidth / 2, window.innerHeight / 3);
                const finalArr = state.rounds_tree['Финал'] || [];
                if (window.trackSmartTournament) {
                    window.trackSmartTournament('win', {
                        id: data.id,
                        champion: state.champion,
                        totalMatches: state.total_matches,
                        finalMatch: finalArr[0] || null
                    });
                }
                fetchProfile();
            }
        } else {
            const percent = Math.round((state.played_matches / state.total_matches) * 100);
            document.getElementById('battle-round').textContent = state.round_name;
            document.getElementById('battle-title').textContent = data.title;
            document.getElementById('progress-text').textContent = `Матч ${state.played_matches + 1} из ${state.total_matches}`;
            document.getElementById('progress-percent').textContent = `${percent}%`;
            document.getElementById('progress-fill').style.width = `${percent}%`;

            document.getElementById('contender-0').textContent = state.current_round[0];
            document.getElementById('contender-1').textContent = state.current_round[1];
            showScreen('battle');
        }
    }

    function renderBracket(roundsTree) {
        const grid = document.getElementById('bracket-grid');
        grid.innerHTML = '';

        for (const [roundTitle, matches] of Object.entries(roundsTree)) {
            const roundCol = document.createElement('div');
            roundCol.className = 'bracket-round';

            const header = document.createElement('div');
            header.className = 'round-header';
            header.textContent = roundTitle;
            roundCol.appendChild(header);

            matches.forEach(m => {
                const card = document.createElement('div');
                card.className = 'match-card';

                [m.p1, m.p2].forEach(player => {
                    const row = document.createElement('div');
                    const isWinner = m.winner === player;
                    row.className = `match-player ${isWinner ? 'is-winner' : 'is-loser'}`;

                    const nameSpan = document.createElement('span');
                    nameSpan.textContent = player;
                    row.appendChild(nameSpan);

                    if (isWinner) {
                        const check = document.createElement('span');
                        check.textContent = '✓';
                        row.appendChild(check);
                    }
                    card.appendChild(row);
                });

                roundCol.appendChild(card);
            });

            grid.appendChild(roundCol);
        }
    }

    const rarityLabels = {
        common: 'Обычное',
        rare: 'Редкое',
        epic: 'Эпическое',
        legendary: 'Легендарное'
    };

    function renderAchievements() {
        evaluateAchievements();
        const grid = document.getElementById('achievements-grid');
        const progressEl = document.getElementById('ach-progress-text');
        const progressFill = document.getElementById('ach-progress-fill');
        if (!grid || !window.ACHIEVEMENTS_LIST || !window.USER_PROGRESS) return;

        const unlockedSet = new Set(window.USER_PROGRESS.unlocked_ids || []);
        const total = window.ACHIEVEMENTS_LIST.length;
        const unlockedCount = unlockedSet.size;
        const percent = total > 0 ? Math.round((unlockedCount / total) * 100) : 0;

        if (progressEl) progressEl.textContent = `${unlockedCount} / ${total} (${percent}%)`;
        if (progressFill) progressFill.style.width = `${percent}%`;

        grid.innerHTML = '';
        window.ACHIEVEMENTS_LIST.forEach(a => {
            const isOk = unlockedSet.has(a.id);
            if (achFilter === 'unlocked' && !isOk) return;
            if (achFilter === 'locked' && isOk) return;

            const isHiddenSecret = a.secret && !isOk;
            const card = document.createElement('div');
            card.className = `ach-card r-${a.rarity} ${isOk ? 'unlocked' : ''}`;
            card.innerHTML = `
                <div class="ach-icon">${isHiddenSecret ? '❓' : a.icon}</div>
                <div>
                    <span class="ach-rarity rarity-${a.rarity}">${isHiddenSecret ? 'Секретное' : rarityLabels[a.rarity]}</span>
                    <div class="ach-title">${isHiddenSecret ? '???' : a.title}</div>
                    <div class="ach-desc">${isHiddenSecret ? 'Условие скрыто до разблокировки' : a.desc}</div>
                </div>
            `;
            grid.appendChild(card);
        });
    }

    document.querySelectorAll('.ach-filter').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.ach-filter').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            achFilter = btn.dataset.filter;
            renderAchievements();
        });
    });

    function renderHistoryList(history) {
        const list = document.getElementById('history-list');
        list.innerHTML = '';

        if (!history || history.length === 0) {
            const empty = document.createElement('p');
            empty.className = 'subtitle';
            empty.textContent = 'У вас пока нет сохраненных турниров. Нажмите на логотип, чтобы создать первый!';
            list.appendChild(empty);
            return;
        }

        history.forEach(item => {
            const row = document.createElement('div');
            row.className = 'history-item';

            const info = document.createElement('div');
            const title = document.createElement('div');
            title.className = 'history-item-title';
            title.textContent = item.title;

            const meta = document.createElement('div');
            meta.className = 'history-item-meta';
            meta.textContent = item.champion
                ? `🏆 Чемпион: ${item.champion} • ${item.created_at}`
                : `⚔️ В процессе (${item.round_name}) • ${item.created_at}`;

            info.appendChild(title);
            info.appendChild(meta);

            const openBtn = document.createElement('button');
            openBtn.className = 'btn btn-secondary btn-sm';
            openBtn.textContent = item.champion ? 'Открыть сетку' : 'Продолжить';
            openBtn.addEventListener('click', async () => {
                const res = await fetch(`api.php?action=get&id=${encodeURIComponent(item.id)}`);
                if (res.ok) {
                    const tData = await res.json();
                    if (!tData.state.champion && window.trackSmartTournament) {
                        window.trackSmartTournament('resume', { id: tData.id });
                    }
                    renderTournament(tData);
                }
            });

            row.appendChild(info);
            row.appendChild(openBtn);
            list.appendChild(row);
        });
    }
    const titleInput = document.getElementById('preset-title');
    const itemsTextarea = document.getElementById('preset-items');
    const counterBadge = document.getElementById('counter');

    function updateCounter() {
        const lines = itemsTextarea.value.split('\n').map(s => s.trim()).filter(Boolean);
        counterBadge.textContent = `${lines.length} шт.`;
        counterBadge.className = [4, 8, 16].includes(lines.length) ? 'badge badge-ok' : 'badge badge-err';
    }

    document.querySelectorAll('[data-preset]').forEach(btn => {
        btn.addEventListener('click', () => {
            const p = presets[btn.dataset.preset];
            titleInput.value = p.title;
            itemsTextarea.value = p.items.join('\n');
            updateCounter();
            showError(null);
        });
    });

    itemsTextarea.addEventListener('input', updateCounter);
    updateCounter();

    async function createNewTournament(title, items) {
        const res = await fetch('api.php?action=create', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title, items })
        });
        const data = await res.json();
        if (!res.ok) {
            showError(data.error || 'Ошибка создания турнира');
            return;
        }
        lastCreatedPayload = { title, items };
        if (currentUser && window.trackSmartTournament) {
            window.trackSmartTournament('create', { title, items });
        }
        await fetchProfile();
        renderTournament(data);
    }

    document.getElementById('create-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        showError(null);
        const items = itemsTextarea.value.split('\n').map(s => s.trim()).filter(Boolean);
        await createNewTournament(titleInput.value, items);
    });

    document.getElementById('rematch-btn').addEventListener('click', async () => {
        if (lastCreatedPayload) {
            await createNewTournament(lastCreatedPayload.title, lastCreatedPayload.items);
        } else if (lastFinishedData) {
            const firstRoundKey = Object.keys(lastFinishedData.state.rounds_tree)[0];
            const matches = lastFinishedData.state.rounds_tree[firstRoundKey] || [];
            const items = [];
            matches.forEach(m => { items.push(m.p1, m.p2); });
            if (items.length >= 4) {
                await createNewTournament(lastFinishedData.title, items);
            }
        }
    });

    document.getElementById('export-btn').addEventListener('click', () => {
        if (!lastFinishedData) return;
        let text = `ТУРНИР: ${lastFinishedData.title}\nЧЕМПИОН: ${lastFinishedData.state.champion}\n\nИТОГИ ПО РАУНДАМ:\n`;
        for (const [rTitle, matches] of Object.entries(lastFinishedData.state.rounds_tree)) {
            text += `\n--- ${rTitle} ---\n`;
            matches.forEach(m => {
                text += `${m.p1} vs ${m.p2} -> Победитель: ${m.winner}\n`;
            });
        }
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `tournament-${lastFinishedData.id}.txt`;
        a.click();
    });

    async function handleVote(winner, clientX = null, clientY = null, fromKeyboard = false) {
        if (!currentTournamentId || isVoting) return;
        isVoting = true;

        const loser = winner === 0 ? 1 : 0;

        if (currentUser) {
            if (fromKeyboard && window.trackSmartTournament) {
                window.trackSmartTournament('kbd_vote');
            }
            const cfg = TIER_CONFIG[currentUser.tier || 'player'];
            const winCard = document.getElementById(`card-${winner}`);
            const loseCard = document.getElementById(`card-${loser}`);
            const vsBadge = document.getElementById('vs-badge');
            const arenaBox = document.getElementById('arena-box');

            winCard.classList.add(cfg.winAnim);
            loseCard.classList.add(cfg.loseAnim);
            vsBadge.classList.add('fx-vs-hit');
            if (cfg.shakeArena && arenaBox) arenaBox.classList.add('fx-arena-shake');

            const rect = winCard.getBoundingClientRect();
            triggerTierEffects(clientX ?? (rect.left + rect.width / 2), clientY ?? (rect.top + rect.height / 2));

            await new Promise(r => setTimeout(r, 450));

            winCard.classList.remove(cfg.winAnim);
            loseCard.classList.remove(cfg.loseAnim);
            vsBadge.classList.remove('fx-vs-hit');
            if (arenaBox) arenaBox.classList.remove('fx-arena-shake');
        }

        const res = await fetch('api.php?action=vote', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: currentTournamentId, winner })
        });

        const data = await res.json();
        isVoting = false;
        if (res.ok) {
            renderTournament(data);
        }
    }

    document.querySelectorAll('.contender-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            handleVote(parseInt(btn.dataset.winner, 10), e.clientX, e.clientY, false);
        });
    });

    document.getElementById('coinflip-btn').addEventListener('click', () => {
        if (!currentUser || !['pro', 'batya'].includes(currentUser.tier)) return;
        const randomWinner = Math.random() < 0.5 ? 0 : 1;
        handleVote(randomWinner);
    });

    document.getElementById('undo-btn').addEventListener('click', async () => {
        if (!currentUser || currentUser.tier !== 'batya' || !currentTournamentId) return;
        const res = await fetch('api.php?action=undo', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: currentTournamentId })
        });
        if (res.ok) {
            renderTournament(await res.json());
        }
    });

    document.addEventListener('keydown', (e) => {
        if (screens.battle.classList.contains('hidden')) return;
        if (e.key === 'ArrowLeft') handleVote(0, null, null, true);
        if (e.key === 'ArrowRight') handleVote(1, null, null, true);
    });
    const plansModal = document.getElementById('plans-modal');
    document.getElementById('nav-plans-btn').addEventListener('click', () => plansModal.classList.remove('hidden'));
    document.getElementById('plans-close').addEventListener('click', () => plansModal.classList.add('hidden'));

    document.querySelectorAll('.select-plan-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
            if (!currentUser) {
                plansModal.classList.add('hidden');
                openAuthModal();
                return;
            }
            const tier = btn.dataset.tier;
            const res = await fetch('api.php?action=set_tier', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ tier })
            });
            if (res.ok) {
                const data = await res.json();
                currentUser = data.user;
                updateAuthUI();
                plansModal.classList.add('hidden');
            }
        });
    });

    document.querySelectorAll('.eye-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const input = document.getElementById(btn.dataset.target);
            if (!input) return;
            const isHidden = input.type === 'password';
            input.type = isHidden ? 'text' : 'password';
            btn.textContent = isHidden ? '🙈' : '👁️';
        });
    });

    const authModal = document.getElementById('auth-modal');
    const authError = document.getElementById('auth-error');
    const confirmGroup = document.getElementById('auth-confirm-group');
    const confirmInput = document.getElementById('auth-password-confirm');

    function openAuthModal() {
        authError.classList.add('hidden');
        authModal.classList.remove('hidden');
    }

    document.getElementById('nav-auth-btn').addEventListener('click', openAuthModal);
    document.getElementById('banner-login-link').addEventListener('click', (e) => {
        e.preventDefault();
        openAuthModal();
    });
    document.getElementById('auth-close').addEventListener('click', () => authModal.classList.add('hidden'));

    document.querySelectorAll('.auth-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.auth-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            authMode = tab.dataset.tab;

            const isReg = authMode === 'register';
            confirmGroup.classList.toggle('hidden', !isReg);
            confirmInput.required = isReg;

            document.getElementById('auth-submit-btn').textContent =
                isReg ? 'Создать аккаунт' : 'Войти в аккаунт';
            authError.classList.add('hidden');
        });
    });

    document.getElementById('auth-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        authError.classList.add('hidden');

        const username = document.getElementById('auth-username').value;
        const password = document.getElementById('auth-password').value;
        const password_confirm = confirmInput.value;

        if (authMode === 'register' && password !== password_confirm) {
            authError.textContent = '⚠️ Введённые пароли не совпадают';
            authError.classList.remove('hidden');
            return;
        }

        const res = await fetch(`api.php?action=${authMode}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password, password_confirm })
        });

        const data = await res.json();
        if (!res.ok) {
            authError.textContent = '⚠️ ' + (data.error || 'Ошибка авторизации');
            authError.classList.remove('hidden');
            return;
        }

        await fetchProfile();
        authModal.classList.add('hidden');
        document.getElementById('auth-form').reset();
        document.getElementById('auth-password').type = 'password';
        confirmInput.type = 'password';
        document.querySelectorAll('.eye-btn').forEach(b => b.textContent = '👁️');
    });

    document.getElementById('nav-logout-btn').addEventListener('click', async () => {
        await fetch('api.php?action=logout', { method: 'POST' });
        currentUser = null;
        if (window.loadUserProgressFromServer) window.loadUserProgressFromServer(null);
        updateAuthUI();
        resetApp();
    });

    document.getElementById('nav-history-btn').addEventListener('click', async () => {
        const profile = await fetchProfile();
        renderAchievements();
        renderHistoryList(profile.history);
        showScreen('history');
    });

    function resetApp(e) {
        if (e) e.preventDefault();
        currentTournamentId = null;
        const url = new URL(window.location);
        url.searchParams.delete('id');
        window.history.replaceState({}, '', url);
        showError(null);
        showScreen('create');
    }

    document.getElementById('nav-home').addEventListener('click', resetApp);
    document.getElementById('restart-btn').addEventListener('click', resetApp);

    document.getElementById('copy-link-btn').addEventListener('click', function () {
        navigator.clipboard.writeText(window.location.href).then(() => {
            if (currentUser && window.trackSmartTournament) {
                window.trackSmartTournament('share');
            }
            const orig = this.textContent;
            this.textContent = '✅ Ссылка скопирована!';
            setTimeout(() => this.textContent = orig, 2000);
        });
    });

    fetchProfile().then(() => {
        const initialId = new URLSearchParams(window.location.search).get('id');
        if (initialId) {
            fetch(`api.php?action=get&id=${encodeURIComponent(initialId)}`)
                .then(res => res.ok ? res.json() : Promise.reject())
                .then(data => renderTournament(data))
                .catch(() => resetApp());
        }
    });
});
