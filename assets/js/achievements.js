(function () {
    const defaultData = {
        konami_unlocked: false,
        blitz_tournament: false,
        long_tournament: false,
        dark_horse_win: false,
        anti_mainstream_win: false,
        giant_killer_final: false,
        same_letter_final: false,
        palindrome_title: false,
        resumed_and_won: false,
        unique_themes: [],
        shared_result: false,
        kbd_votes: 0,
        unlocked_ids: []
    };

    window.USER_PROGRESS = Object.assign({}, defaultData);

    window.loadUserProgressFromServer = function (serverData) {
        window.USER_PROGRESS = Object.assign({}, defaultData, serverData || {});
    };

    function persistToDB() {
        if (window.syncProgressToDB) {
            window.syncProgressToDB(window.USER_PROGRESS);
        }
    }

    // Детектор Konami-кода (↑ ↑ ↓ ↓ ← → ← → B A)
    const konamiSeq = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
    let konamiIdx = 0;

    document.addEventListener('keydown', (e) => {
        const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
        if (key === konamiSeq[konamiIdx]) {
            konamiIdx++;
            if (konamiIdx === konamiSeq.length) {
                window.USER_PROGRESS.konami_unlocked = true;
                konamiIdx = 0;
                persistToDB();
                if (window.triggerAchievementCheck) window.triggerAchievementCheck();
            }
        } else {
            konamiIdx = 0;
        }
    });

    function isPalindrome(str) {
        const clean = str.toLowerCase().replace(/[^a-zа-яё0-9]/gi, '');
        return clean.length >= 3 && clean === clean.split('').reverse().join('');
    }

    window.trackSmartTournament = function (event, payload) {
        const c = window.USER_PROGRESS;

        if (event === 'create') {
            c.current_start_time = Date.now();
            c.last_seed_item = payload.items[payload.items.length - 1];
            const sortedAlpha = [...payload.items].sort((a, b) => a.localeCompare(b, 'ru'));
            c.last_alpha_item = sortedAlpha[sortedAlpha.length - 1];
            c.resumed_id = null;

            if (isPalindrome(payload.title)) c.palindrome_title = true;

            const themeKey = payload.title.toLowerCase().trim().slice(0, 12);
            if (themeKey && !c.unique_themes.includes(themeKey)) {
                c.unique_themes.push(themeKey);
            }
        }

        if (event === 'kbd_vote') {
            c.kbd_votes = (c.kbd_votes || 0) + 1;
        }

        if (event === 'resume') {
            c.resumed_id = payload.id;
        }

        if (event === 'share') {
            c.shared_result = true;
        }

        if (event === 'win') {
            const durationSec = (Date.now() - (c.current_start_time || Date.now())) / 1000;
            if (c.current_start_time && durationSec <= payload.totalMatches * 2) c.blitz_tournament = true;
            if (c.current_start_time && durationSec >= 120) c.long_tournament = true;

            if (c.last_seed_item && payload.champion === c.last_seed_item) c.dark_horse_win = true;
            if (c.last_alpha_item && payload.champion === c.last_alpha_item) c.anti_mainstream_win = true;
            if (c.resumed_id && c.resumed_id === payload.id) c.resumed_and_won = true;

            if (payload.finalMatch) {
                const { p1, p2, winner } = payload.finalMatch;
                const loser = winner === p1 ? p2 : p1;
                if (loser.length - winner.length >= 8) c.giant_killer_final = true;
                if (p1[0] && p2[0] && p1[0].toLowerCase() === p2[0].toLowerCase()) c.same_letter_final = true;
            }
        }

        persistToDB();
        if (window.triggerAchievementCheck) window.triggerAchievementCheck();
    };

    window.ACHIEVEMENTS_LIST = [
        { id: 'first_win', icon: '🏆', rarity: 'common', title: 'Первый триумф', desc: 'Довести свой первый турнир до финала', check: s => s.completed_tournaments >= 1 },
        { id: 'curator_3', icon: '🎭', rarity: 'common', title: 'Куратор', desc: 'Создать 3 турнира на разные темы', check: (s, c) => c.unique_themes.length >= 3 },
        { id: 'ambassador', icon: '🔗', rarity: 'common', title: 'Глашатай', desc: 'Поделиться ссылкой на итоги турнира', check: (s, c) => c.shared_result },
        { id: 'kbd_master', icon: '⌨️', rarity: 'common', title: 'Тактик', desc: 'Сделать 5 выборов стрелками клавиатуры', check: (s, c) => c.kbd_votes >= 5 },
        { id: 'blitz', icon: '⚡', rarity: 'rare', title: 'Интуитивный блиц', desc: 'Пройти турнир быстрее, чем по 2 сек на матч', check: (s, c) => c.blitz_tournament },
        { id: 'philosopher', icon: '⚖️', rarity: 'rare', title: 'Тяжесть короны', desc: 'Обдумывать решения в турнире дольше 2 минут', check: (s, c) => c.long_tournament },
        { id: 'chronicler', icon: '📜', rarity: 'rare', title: 'Хроникёр', desc: 'Вернуться к отложенному турниру из профиля и завершить его', check: (s, c) => c.resumed_and_won },
        { id: 'big_arena', icon: '🏟️', rarity: 'rare', title: 'Большой шлем', desc: 'Завершить сетку на 16 участников', check: s => s.has_16_bracket && s.completed_tournaments >= 1 },
        { id: 'same_letter', icon: '🔠', rarity: 'rare', title: 'Битва тёзок', desc: 'Столкнуть в финале двух претендентов на одну букву', check: (s, c) => c.same_letter_final },
        { id: 'giant_killer', icon: '🗡️', rarity: 'epic', title: 'Давид и Голиаф', desc: 'Победить в финале соперника, чье название длиннее на 8+ букв', check: (s, c) => c.giant_killer_final },
        { id: 'sec_dark_horse', icon: '🐎', rarity: 'epic', secret: true, title: 'Тёмная лошадка', desc: 'Сделать чемпионом участника с последней позиции списка', check: (s, c) => c.dark_horse_win },
        { id: 'sec_alpha', icon: '🔚', rarity: 'epic', secret: true, title: 'Против течения', desc: 'Привести к победе участника на последнюю букву алфавита', check: (s, c) => c.anti_mainstream_win },
        { id: 'sec_palindrome', icon: '🪞', rarity: 'epic', secret: true, title: 'Зеркальный зал', desc: 'Создать турнир с названием-палиндромом (например, «Шалаш»)', check: (s, c) => c.palindrome_title },
        { id: 'sec_konami', icon: '🕹️', rarity: 'legendary', secret: true, title: 'Код старой школы', desc: 'Ввести классический Konami-код (↑↑↓↓←→←→BA)', check: (s, c) => c.konami_unlocked },
        { id: 'platinum', icon: '👑', rarity: 'legendary', title: 'Абсолютный чемпион', desc: 'Открыть все достижения в системе', check: (s, c, cnt) => cnt >= 14 }
    ];
})();
