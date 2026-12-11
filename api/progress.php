<?php

declare(strict_types=1);

const SCORE_COLUMNS = [
    'feedbackInvaders' => 'feedback_invaders',
    'feedbackInvadersEndless' => 'feedback_invaders_endless',
    'cyberRun' => 'cyber_run',
    'pixelPunch' => 'pixel_punch',
    'deadlineDrive' => 'deadline_drive',
];
const MAX_SAFE_NUMBER = 9_007_199_254_740_991;
const FILE_BOMBER = 'file-bomber';
// These server-owned event IDs cannot collide with client submissions (which exclude colons).
const CAMPAIGN_EVENTS = [
    'cyberRun' => 'campaign:cyberRun',
    'pixelPunch' => 'campaign:pixelPunch',
    'deadlineDrive' => 'campaign:deadlineDrive',
];

function publicStats(array $user, ?PDO $db = null): array
{
    $stats = ['gamesPlayed' => (int) $user['games_played']];
    foreach (SCORE_COLUMNS as $key => $column) {
        $stats[$key] = (int) $user[$column];
    }
    $stats['feedbackInvadersStoryCompleted'] = (bool) $user['feedback_invaders_story_completed']
        || $stats['feedbackInvadersEndless'] > 0;
    $wins = $stats['feedbackInvadersStoryCompleted'] ? ['feedbackInvaders'] : [];
    if ($db) {
        $markers = query($db, "SELECT event_id FROM arcade_score_events WHERE user_id = ? AND event_id LIKE 'campaign:%'",
            [$user['id']])->fetchAll(PDO::FETCH_COLUMN);
        foreach (CAMPAIGN_EVENTS as $game => $marker) {
            if (in_array($marker, $markers, true)) $wins[] = $game;
        }
    }
    $stats['completedCampaigns'] = $wins;
    return $stats;
}

function scoreColumn(mixed $game): string
{
    if (!is_string($game) || !isset(SCORE_COLUMNS[$game])) {
        invalidInput('Gioco non valido.');
    }
    return SCORE_COLUMNS[$game];
}

function saveScore(PDO $db, ?array $session, array $body): array
{
    $actor = requireActor($session, $body);
    $game = $body['gameKey'] ?? null;
    $column = scoreColumn($game);
    $score = $body['score'] ?? null;
    $countGame = $body['countGame'] ?? true;
    $completed = $body['storyCompleted'] ?? false;
    $eventId = $body['eventId'] ?? null;
    if (!is_int($score) || $score < 0 || $score > MAX_SAFE_NUMBER || !is_bool($countGame) || !is_bool($completed)
        || ($completed && $game !== 'feedbackInvaders' && !isset(CAMPAIGN_EVENTS[$game]))
        || ($eventId !== null && (!is_string($eventId) || !preg_match('/\A[a-zA-Z0-9_-]{1,64}\z/', $eventId)))) {
        invalidInput('Risultato non valido.');
    }
    if ($score === 0 && !$completed) {
        return ['user' => publicUser($actor, $db), 'acceptedEventId' => $eventId];
    }

    $user = transaction($db, static function () use ($db, $session, $body, $game, $column, $score, $countGame, $completed, $eventId): array {
        $user = lockSessionUser($db, $session, $body);
        if ($eventId !== null) {
            try {
                query($db, 'INSERT INTO arcade_score_events (user_id, event_id) VALUES (?, ?)', [$user['id'], $eventId]);
            } catch (PDOException $error) {
                if (!duplicateKey($error)) {
                    throw $error;
                }
                return $user;
            }
        }
        $score = max((int) $user[$column], $score);
        $games = min(MAX_SAFE_NUMBER, (int) $user['games_played'] + (int) $countGame);
        if ($completed && isset(CAMPAIGN_EVENTS[$game])) {
            query($db, 'INSERT INTO arcade_score_events (user_id, event_id) VALUES (?, ?)
                        ON DUPLICATE KEY UPDATE event_id = VALUES(event_id)', [$user['id'], CAMPAIGN_EVENTS[$game]]);
        }
        $invadersCompleted = (int) (($game === 'feedbackInvaders' && $completed) || $user['feedback_invaders_story_completed']);
        query($db, "UPDATE arcade_users SET $column = ?, games_played = ?, feedback_invaders_story_completed = ? WHERE id = ?",
            [$score, $games, $invadersCompleted, $user['id']]);
        return array_replace($user, [$column => $score, 'games_played' => $games, 'feedback_invaders_story_completed' => $invadersCompleted]);
    });
    return ['user' => publicUser($user, $db), 'acceptedEventId' => $eventId];
}

function mergeGuestProgress(PDO $db, string $accountId, string $guestId): void
{
    $maxScores = [];
    foreach (SCORE_COLUMNS as $column) {
        $maxScores[] = "dst.$column = GREATEST(dst.$column, src.$column)";
    }
    $scores = implode(', ', $maxScores);
    query($db, "UPDATE arcade_users dst JOIN arcade_users src ON src.id = ?
                SET $scores,
                    dst.games_played = LEAST(dst.games_played + src.games_played, " . MAX_SAFE_NUMBER . "),
                    dst.feedback_invaders_story_completed =
                        GREATEST(dst.feedback_invaders_story_completed, src.feedback_invaders_story_completed)
                WHERE dst.id = ?", [$guestId, $accountId]);

    $guestStory = query($db, 'SELECT save_data, updated_at FROM arcade_story_saves WHERE user_id = ? AND game = ?',
        [$guestId, FILE_BOMBER])->fetch();
    if ($guestStory) {
        query($db, 'INSERT INTO arcade_story_saves (user_id, game, save_data, updated_at)
                    VALUES (?, ?, ?, ?)
                    ON DUPLICATE KEY UPDATE
                        save_data = IF(VALUES(updated_at) > updated_at, VALUES(save_data), save_data),
                        updated_at = GREATEST(VALUES(updated_at), updated_at)',
            [$accountId, FILE_BOMBER, $guestStory['save_data'], $guestStory['updated_at']]);
    }
    query($db, 'INSERT IGNORE INTO arcade_score_events (user_id, event_id)
                SELECT ?, event_id FROM arcade_score_events WHERE user_id = ?', [$accountId, $guestId]);
    query($db, 'INSERT IGNORE INTO arcade_advice (user_id, advice_date, advice_text)
                SELECT ?, advice_date, advice_text FROM arcade_advice WHERE user_id = ?', [$accountId, $guestId]);
    query($db, 'DELETE FROM arcade_users WHERE id = ?', [$guestId]);
}

function leaderboard(PDO $db, ?array $session, array $body): array
{
    $column = scoreColumn($body['gameKey'] ?? null);
    $id = $session['user']['id'] ?? '';
    $rows = query($db, "WITH ranked AS (
                            SELECT id, username, $column AS score,
                                   ROW_NUMBER() OVER (ORDER BY $column DESC, username, id) AS rank_number
                            FROM arcade_users WHERE email IS NOT NULL AND $column > 0
                        )
                        SELECT id, username, score, rank_number
                        FROM ranked WHERE rank_number <= 10 OR id = ?
                        ORDER BY rank_number", [$id])->fetchAll();
    $records = [];
    $myRecord = null;
    foreach ($rows as $row) {
        $record = ['username' => $row['username'], 'score' => (int) $row['score'], 'rank' => (int) $row['rank_number']];
        if ($record['rank'] <= 10) {
            $records[] = $record;
        }
        if ($row['id'] === $id) {
            $myRecord = $record;
        }
    }
    return ['records' => $records, 'myRecord' => $myRecord];
}

function storyGame(array $body): string
{
    if (($body['game'] ?? null) !== FILE_BOMBER) {
        invalidInput('Storia non disponibile per questo gioco.');
    }
    return FILE_BOMBER;
}

function loadStory(PDO $db, ?array $session, array $body): array
{
    $user = requireActor($session, $body);
    $game = storyGame($body);
    $saved = query($db, 'SELECT save_data, updated_at FROM arcade_story_saves
                        WHERE user_id = ? AND game = ?', [$user['id'], $game])->fetch();
    $save = $saved ? json_decode($saved['save_data'], false, 32, JSON_THROW_ON_ERROR) : null;
    if ($save instanceof stdClass) {
        unset($save->arcadeWriteFingerprint);
    }
    return ['save' => $save, 'version' => $saved ? $saved['updated_at'] : null];
}

function isGameNumber(mixed $value): bool
{
    return (is_int($value) || is_float($value)) && is_finite($value) && abs($value) <= MAX_SAFE_NUMBER;
}

function isStoryGrid(mixed $grid): bool
{
    if (!is_array($grid) || count($grid) !== 15) {
        return false;
    }
    foreach ($grid as $row) {
        if (!is_array($row) || count($row) !== 13) {
            return false;
        }
    }
    return true;
}

function validatedStory(mixed $save): stdClass
{
    if (!$save instanceof stdClass || !is_int($save->level ?? null) || $save->level < 1 || $save->level > 50
        || !isGameNumber($save->score ?? null) || $save->score < 0
        || !is_int($save->lives ?? null) || $save->lives <= 0
        || !in_array($save->currentBoss ?? null, ['LAURA', 'GUIDO'], true)) {
        invalidInput('Salvataggio della storia non valido.');
    }
    foreach (['maxBombs', 'bombRange', 'speed'] as $stat) {
        if (!isGameNumber($save->playerStats->$stat ?? null)) {
            invalidInput('Salvataggio della storia non valido.');
        }
    }
    if (isset($save->board)) {
        $board = $save->board;
        if (!$board instanceof stdClass || !isStoryGrid($board->map ?? null) || !isStoryGrid($board->blockData ?? null)
            || !isGameNumber($board->player->x ?? null) || !isGameNumber($board->player->y ?? null)
            || !in_array($board->state ?? null, ['ERA_INTRO', 'playing'], true)) {
            invalidInput('Salvataggio della storia non valido.');
        }
        foreach (['bombs', 'explosions', 'powerups', 'enemies'] as $key) {
            if (!is_array($board->$key ?? null)) {
                invalidInput('Salvataggio della storia non valido.');
            }
        }
    }
    return $save;
}

function storyExpectedVersion(array $body): ?string
{
    $version = $body['expectedVersion'] ?? null;
    if ($version !== null && (!is_string($version)
        || !preg_match('/\A[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{6})?\z/', $version))) {
        invalidInput('Versione del salvataggio non valida.');
    }
    return $version;
}

function saveStory(PDO $db, ?array $session, array $body): array
{
    $game = storyGame($body);
    if (!array_key_exists('expectedVersion', $body)) {
        invalidInput('Versione del salvataggio mancante. Ricarica la pagina.');
    }
    $expectedVersion = storyExpectedVersion($body);
    $save = validatedStory($body['save'] ?? null);
    unset($save->arcadeWriteFingerprint);
    $writeId = $body['writeId'] ?? null;
    if ($writeId !== null && (!is_string($writeId) || !preg_match('/\A[a-zA-Z0-9_-]{1,64}\z/', $writeId))) {
        invalidInput('Identificatore del salvataggio non valido.');
    }
    $stored = clone $save;
    $fingerprint = null;
    if ($writeId !== null) {
        // A retry can recover a lost response while that exact write is still current.
        $fingerprint = hash('sha256', json_encode([$writeId, $expectedVersion, $save], JSON_THROW_ON_ERROR));
        $stored->arcadeWriteFingerprint = $fingerprint;
    }
    $encoded = json_encode($stored, JSON_THROW_ON_ERROR);
    $version = transaction($db, static function () use ($db, $session, $body, $game, $expectedVersion, $fingerprint, $encoded): string {
        $user = lockSessionUser($db, $session, $body);
        $key = [$user['id'], $game];
        $current = query($db, 'SELECT save_data, updated_at FROM arcade_story_saves
                              WHERE user_id = ? AND game = ? FOR UPDATE', $key)->fetch();
        $currentVersion = $current ? $current['updated_at'] : null;
        if ($currentVersion !== $expectedVersion) {
            if ($current && $fingerprint !== null) {
                $currentSave = json_decode($current['save_data'], false, 32, JSON_THROW_ON_ERROR);
                if (($currentSave->arcadeWriteFingerprint ?? null) === $fingerprint) {
                    return $currentVersion;
                }
            }
            throw new ApiError(409, 'STORY_SAVE_CONFLICT', 'Il salvataggio della storia è cambiato.');
        }
        query($db, 'INSERT INTO arcade_story_saves (user_id, game, save_data) VALUES (?, ?, ?)
                    ON DUPLICATE KEY UPDATE save_data = VALUES(save_data),
                        updated_at = GREATEST(CURRENT_TIMESTAMP(6), TIMESTAMPADD(MICROSECOND, 1, updated_at))',
            [...$key, $encoded]);
        return query($db, 'SELECT updated_at FROM arcade_story_saves WHERE user_id = ? AND game = ?', $key)->fetchColumn();
    });
    return ['save' => $save, 'version' => $version];
}

function clearStory(PDO $db, ?array $session, array $body): array
{
    $game = storyGame($body);
    $expectedVersion = storyExpectedVersion($body);
    $cleared = transaction($db, static function () use ($db, $session, $body, $game, $expectedVersion): bool {
        $user = lockSessionUser($db, $session, $body);
        $key = [$user['id'], $game];
        if (array_key_exists('expectedVersion', $body)) {
            $version = query($db, 'SELECT updated_at FROM arcade_story_saves
                                  WHERE user_id = ? AND game = ?', $key)->fetchColumn();
            if ($version === false) {
                return true;
            }
            if ($version !== $expectedVersion) {
                return false;
            }
        }
        query($db, 'DELETE FROM arcade_story_saves WHERE user_id = ? AND game = ?', $key);
        return true;
    });
    return ['save' => null, 'cleared' => $cleared];
}

function listAdvice(PDO $db, ?array $session, array $body): array
{
    $user = requireActor($session, $body);
    $entries = query($db, 'SELECT advice_date AS `date`, advice_text AS `text`
                          FROM arcade_advice WHERE user_id = ? ORDER BY advice_date DESC', [$user['id']])->fetchAll();
    return ['entries' => $entries];
}

function saveAdvice(PDO $db, ?array $session, array $body): array
{
    $date = $body['date'] ?? null;
    $now = time();
    $allowed = [gmdate('Y-m-d', $now - 86400), gmdate('Y-m-d', $now), gmdate('Y-m-d', $now + 86400)];
    if (!in_array($date, $allowed, true)) {
        invalidInput('Data del consiglio non valida.');
    }
    $text = textInput($body['text'] ?? null, 180, 'Consiglio non valido.', true);
    $entry = transaction($db, static function () use ($db, $session, $body, $date, $text): array {
        $user = lockSessionUser($db, $session, $body);
        query($db, 'INSERT INTO arcade_advice (user_id, advice_date, advice_text) VALUES (?, ?, ?)
                    ON DUPLICATE KEY UPDATE advice_date = VALUES(advice_date)', [$user['id'], $date, $text]);
        $saved = query($db, 'SELECT advice_text FROM arcade_advice WHERE user_id = ? AND advice_date = ?',
            [$user['id'], $date])->fetchColumn();
        return ['date' => $date, 'text' => $saved];
    });
    return ['entry' => $entry];
}
