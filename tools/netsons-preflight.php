<?php

declare(strict_types=1);

// Run temporarily from tools/ on the target HTTPS origin.
ini_set('display_errors', '0');
header('Cache-Control: no-store');
header('Content-Type: application/json; charset=utf-8');

function respond(int $status, array $result): never
{
    http_response_code($status);
    echo json_encode($result, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    exit;
}

$https = strtolower($_SERVER['HTTPS'] ?? '');
$token = $_SERVER['HTTP_X_ARCADE_PREFLIGHT'] ?? '';
$configPath = dirname(__DIR__, 2) . '/arcade-netsons.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST'
    || !in_array($https, ['on', '1'], true)
    || strlen($token) < 32
    || !is_readable($configPath)) {
    respond(404, []);
}

try {
    $config = require $configPath;
} catch (Throwable) {
    respond(404, []);
}

$expectedHash = is_array($config) ? ($config['preflight_token_sha256'] ?? '') : '';
if (!is_string($expectedHash) || strlen($expectedHash) !== 64
    || !hash_equals($expectedHash, hash('sha256', $token))) {
    respond(404, []);
}

$reportedRoot = $_SERVER['DOCUMENT_ROOT'] ?? '';
$documentRoot = $reportedRoot === '' ? false : realpath($reportedRoot);
$result = [
    'php_version' => PHP_VERSION,
    'document_root_matches' => $documentRoot !== false && $documentRoot === realpath(dirname(__DIR__)),
    'pdo_mysql' => class_exists(PDO::class) && in_array('mysql', PDO::getAvailableDrivers(), true),
    'database_connection' => false,
];

try {
    $database = $config['database'] ?? [];
    if ($result['pdo_mysql'] && !empty($database['name']) && !empty($database['username'])) {
        $dsn = sprintf(
            'mysql:host=%s;dbname=%s;charset=utf8mb4',
            $database['host'] ?? 'localhost',
            $database['name']
        );
        $connection = new PDO($dsn, $database['username'], $database['password'] ?? '', [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_TIMEOUT => 4,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        $probe = $connection->prepare('SELECT ?');
        $probe->execute(['Arcade 🎮']);
        $result['database_connection'] = $probe->fetchColumn() === 'Arcade 🎮';
    }
} catch (Throwable) {
    // Keep connection details out of the HTTP response.
}

respond($result['document_root_matches'] && $result['database_connection'] ? 200 : 503, $result);
