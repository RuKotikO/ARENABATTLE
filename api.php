<?php
declare(strict_types=1);

session_start();
header('Content-Type: application/json; charset=utf-8');

$db = new PDO('sqlite:' . __DIR__ . '/database.sqlite');
$db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$db->setAttribute(PDO::ATTR_EMULATE_PREPARES, false);
$db->exec('PRAGMA foreign_keys = ON;');

// 1. Пользователи с уровнем подписки (player | pro | batya)
$db->exec("CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    tier TEXT NOT NULL DEFAULT 'player',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
)");

// 2. Турниры
$db->exec("CREATE TABLE IF NOT EXISTS tournaments (
    id TEXT PRIMARY KEY,
    user_id INTEGER NULL,
    title TEXT NOT NULL,
    state_json TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
)");

// 3. Достижения и прогресс
$db->exec("CREATE TABLE IF NOT EXISTS user_achievements (
    user_id INTEGER PRIMARY KEY,
    progress_json TEXT NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
)");

function jsonResponse(array $data, int $status = 200): void {
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function getCurrentUser(PDO $db): ?array {
    if (empty($_SESSION['user_id'])) {
        return null;
    }
    $stmt = $db->prepare("SELECT id, username, tier FROM users WHERE id = ?");
    $stmt->execute([(int)$_SESSION['user_id']]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row) {
        return null;
    }
    return [
        'id'       => (int)$row['id'],
        'username' => $row['username'],
        'tier'     => $row['tier']
    ];
}

$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';
$input = json_decode(file_get_contents('php://input'), true) ?? [];

// Проверка сессии и профиля
if ($method === 'GET' && $action === 'me') {
    $user = getCurrentUser($db);
    $history = [];
    $progress = null;
    $stats = [
        'total_tournaments'     => 0,
        'completed_tournaments' => 0,
        'total_votes'           => 0,
        'has_16_bracket'        => false
    ];

    if ($user) {
        $stmt = $db->prepare("SELECT id, title, state_json, created_at FROM tournaments WHERE user_id = ? ORDER BY created_at DESC");
        $stmt->execute([$user['id']]);
        while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
            $st = json_decode($row['state_json'], true);
            $stats['total_tournaments']++;
            $stats['total_votes'] += (int)($st['played_matches'] ?? 0);
            if (!empty($st['champion'])) {
                $stats['completed_tournaments']++;
            }
            if (($st['total_items'] ?? 0) === 16) {
                $stats['has_16_bracket'] = true;
            }

            $history[] = [
                'id'         => $row['id'],
                'title'      => $row['title'],
                'champion'   => $st['champion'] ?? null,
                'round_name' => $st['round_name'] ?? '',
                'created_at' => $row['created_at']
            ];
        }

        $achStmt = $db->prepare("SELECT progress_json FROM user_achievements WHERE user_id = ?");
        $achStmt->execute([$user['id']]);
        $achRow = $achStmt->fetch(PDO::FETCH_ASSOC);
        if ($achRow) {
            $progress = json_decode($achRow['progress_json'], true);
        }
    }

    jsonResponse([
        'user'     => $user,
        'history'  => $history,
        'stats'    => $stats,
        'progress' => $progress
    ]);
}

// Смена уровня подписки (Игрок / PRO / Батя)
if ($method === 'POST' && $action === 'set_tier') {
    $user = getCurrentUser($db);
    if (!$user) {
        jsonResponse(['error' => 'Войдите в аккаунт для смены подписки'], 401);
    }

    $tier = $input['tier'] ?? 'player';
    if (!in_array($tier, ['player', 'pro', 'batya'], true)) {
        jsonResponse(['error' => 'Некорректный тариф'], 400);
    }

    $stmt = $db->prepare("UPDATE users SET tier = ? WHERE id = ?");
    $stmt->execute([$tier, $user['id']]);

    jsonResponse(['user' => getCurrentUser($db)]);
}

// Сохранение достижений в БД
if ($method === 'POST' && $action === 'sync_stats') {
    $user = getCurrentUser($db);
    if (!$user) {
        jsonResponse(['error' => 'Необходима авторизация'], 401);
    }

    $progressData = $input['progress'] ?? [];
    $json = json_encode($progressData, JSON_UNESCAPED_UNICODE);

    $stmt = $db->prepare("INSERT INTO user_achievements (user_id, progress_json, updated_at)
                          VALUES (?, ?, CURRENT_TIMESTAMP)
                          ON CONFLICT(user_id) DO UPDATE SET
                          progress_json = excluded.progress_json,
                          updated_at = CURRENT_TIMESTAMP");
    $stmt->execute([$user['id'], $json]);

    jsonResponse(['status' => 'saved']);
}
// Регистрация (базовая подписка 'player')
if ($method === 'POST' && $action === 'register') {
    $username = trim($input['username'] ?? '');
    $password = $input['password'] ?? '';
    $passwordConfirm = $input['password_confirm'] ?? '';

    if (strlen($username) < 3) {
        jsonResponse(['error' => 'Логин должен содержать минимум 3 символа'], 400);
    }
    if (strlen($password) < 6) {
        jsonResponse(['error' => 'Пароль должен содержать минимум 6 символов'], 400);
    }
    if ($password !== $passwordConfirm) {
        jsonResponse(['error' => 'Введённые пароли не совпадают'], 400);
    }

    $hash = password_hash($password, PASSWORD_DEFAULT);
    try {
        $stmt = $db->prepare("INSERT INTO users (username, password_hash, tier) VALUES (?, ?, 'player')");
        $stmt->execute([$username, $hash]);
        $userId = (int)$db->lastInsertId();

        $_SESSION['user_id'] = $userId;

        $initStmt = $db->prepare("INSERT INTO user_achievements (user_id, progress_json) VALUES (?, ?)");
        $initStmt->execute([$userId, json_encode(['unlocked_ids' => []])]);

        jsonResponse(['user' => getCurrentUser($db)], 201);
    } catch (PDOException $e) {
        jsonResponse(['error' => 'Этот логин уже занят'], 400);
    }
}

// Вход
if ($method === 'POST' && $action === 'login') {
    $username = trim($input['username'] ?? '');
    $password = $input['password'] ?? '';

    $stmt = $db->prepare("SELECT * FROM users WHERE username = ?");
    $stmt->execute([$username]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$user || !password_verify($password, $user['password_hash'])) {
        jsonResponse(['error' => 'Неверный логин или пароль'], 401);
    }

    $_SESSION['user_id'] = (int)$user['id'];
    jsonResponse(['user' => getCurrentUser($db)]);
}

// Выход
if ($method === 'POST' && $action === 'logout') {
    session_destroy();
    jsonResponse(['status' => 'ok']);
}

// Получить турнир
if ($method === 'GET' && $action === 'get') {
    $id = $_GET['id'] ?? '';
    $stmt = $db->prepare("SELECT * FROM tournaments WHERE id = ?");
    $stmt->execute([$id]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$row) {
        jsonResponse(['error' => 'Турнир не найден'], 404);
    }

    jsonResponse([
        'id'    => $row['id'],
        'title' => $row['title'],
        'state' => json_decode($row['state_json'], true)
    ]);
}

// Создать турнир (с проверкой подписки для сетки на 16)
if ($method === 'POST' && $action === 'create') {
    $title = trim($input['title'] ?? 'Битва без названия');
    $rawItems = $input['items'] ?? [];
    $items = array_values(array_unique(array_filter(array_map('trim', $rawItems))));
    $count = count($items);
    $user = getCurrentUser($db);

    if (!in_array($count, [4, 8, 16], true)) {
        jsonResponse(['error' => "Нужно ровно 4, 8 или 16 уникальных вариантов (сейчас: {$count})."], 400);
    }

    if ($count === 16 && (!$user || !in_array($user['tier'], ['pro', 'batya'], true))) {
        jsonResponse(['error' => 'Сетка на 16 участников доступна только с подпиской PRO или БАТЯ!'], 403);
    }

    shuffle($items);
    $id = bin2hex(random_bytes(4));
    $roundName = ($count === 2) ? 'Финал' : "1/" . ($count / 2) . " финала";

    $state = [
        'total_items'    => $count,
        'total_matches'  => $count - 1,
        'played_matches' => 0,
        'round_name'     => $roundName,
        'current_round'  => $items,
        'next_round'     => [],
        'champion'       => null,
        'rounds_tree'    => [$roundName => []]
    ];

    $stmt = $db->prepare("INSERT INTO tournaments (id, user_id, title, state_json) VALUES (?, ?, ?, ?)");
    $stmt->execute([$id, $user['id'] ?? null, $title, json_encode($state, JSON_UNESCAPED_UNICODE)]);

    jsonResponse(['id' => $id, 'title' => $title, 'state' => $state], 201);
}

// Голосование
// Голосование (с сохранением снимка для отмены хода у БАТИ)
if ($method === 'POST' && $action === 'vote') {
    $id = $input['id'] ?? '';
    $winnerIndex = (int)($input['winner'] ?? 0);

    $stmt = $db->prepare("SELECT * FROM tournaments WHERE id = ?");
    $stmt->execute([$id]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$row) {
        jsonResponse(['error' => 'Турнир не найден'], 404);
    }

    $state = json_decode($row['state_json'], true);

    if (!$state['champion'] && count($state['current_round']) >= 2) {
        // Сохраняем состояние до хода (без вложенного prev_state)
        $snapshot = $state;
        unset($snapshot['prev_state']);
        $state['prev_state'] = $snapshot;

        $p1 = array_shift($state['current_round']);
        $p2 = array_shift($state['current_round']);
        $chosen = ($winnerIndex === 1) ? $p2 : $p1;

        $state['next_round'][] = $chosen;
        $state['played_matches']++;

        $currentRoundName = $state['round_name'];
        $state['rounds_tree'][$currentRoundName][] = [
            'p1'     => $p1,
            'p2'     => $p2,
            'winner' => $chosen
        ];

        if (empty($state['current_round'])) {
            if (count($state['next_round']) === 1) {
                $state['champion'] = $state['next_round'][0];
            } else {
                $state['current_round'] = $state['next_round'];
                $state['next_round'] = [];
                $rem = count($state['current_round']);
                $nextRoundName = ($rem === 2) ? 'Финал' : "1/" . ($rem / 2) . " финала";
                $state['round_name'] = $nextRoundName;
                $state['rounds_tree'][$nextRoundName] = [];
            }
        }

        $upd = $db->prepare("UPDATE tournaments SET state_json = ? WHERE id = ?");
        $upd->execute([json_encode($state, JSON_UNESCAPED_UNICODE), $id]);
    }

    jsonResponse(['id' => $row['id'], 'title' => $row['title'], 'state' => $state]);
}

// Отмена последнего хода (эксклюзив подписки БАТЯ)
if ($method === 'POST' && $action === 'undo') {
    $user = getCurrentUser($db);
    if (!$user || $user['tier'] !== 'batya') {
        jsonResponse(['error' => 'Отмена хода доступна только с подпиской БАТЯ!'], 403);
    }

    $id = $input['id'] ?? '';
    $stmt = $db->prepare("SELECT * FROM tournaments WHERE id = ?");
    $stmt->execute([$id]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$row) {
        jsonResponse(['error' => 'Турнир не найден'], 404);
    }

    $state = json_decode($row['state_json'], true);
    if (empty($state['prev_state'])) {
        jsonResponse(['error' => 'Нечего отменять'], 400);
    }

    $restored = $state['prev_state'];
    $upd = $db->prepare("UPDATE tournaments SET state_json = ? WHERE id = ?");
    $upd->execute([json_encode($restored, JSON_UNESCAPED_UNICODE), $id]);

    jsonResponse(['id' => $row['id'], 'title' => $row['title'], 'state' => $restored]);
}

jsonResponse(['error' => 'Неизвестный метод API'], 400);
