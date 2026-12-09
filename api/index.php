<?php

declare(strict_types=1);

ini_set('display_errors', '0');
require __DIR__ . '/bootstrap.php';
require __DIR__ . '/accounts.php';
require __DIR__ . '/progress.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

try {
    $action = $_GET['action'] ?? '';
    $config = loadConfig();
    $body = readRequest($config);
    $db = connectDatabase($config['database']);
    $session = currentSession($db);

    $result = match ($action) {
        'session' => ['user' => publicUser(sessionUser($db, $session), $db)],
        'register' => registerAccount($db, $session, $body),
        'login' => logIn($db, $session, $body),
        'logout' => logOut($db, $session),
        'update-account' => updateAccount($db, $session, $body),
        'leaderboard' => leaderboard($db, $session, $body),
        'score' => saveScore($db, $session, $body),
        'story-load' => loadStory($db, $session, $body),
        'story-save' => saveStory($db, $session, $body),
        'story-clear' => clearStory($db, $session, $body),
        'advice-list' => listAdvice($db, $session, $body),
        'advice-save' => saveAdvice($db, $session, $body),
        default => throw new ApiError(404, 'UNKNOWN_ACTION', 'Operazione non disponibile.'),
    };

    respond(200, $result);
} catch (ApiError $error) {
    respond($error->status, ['error' => $error->getMessage(), 'code' => $error->errorCode]);
} catch (Throwable $error) {
    $details = $error instanceof PDOException ? ' SQLSTATE ' . $error->getCode() : '';
    error_log('Arcade API: ' . $error::class . $details);
    respond(500, ['error' => 'Servizio non disponibile. Riprova tra poco.', 'code' => 'INTERNAL_ERROR']);
}
