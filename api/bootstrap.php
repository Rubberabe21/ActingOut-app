<?php

declare(strict_types=1);

const SESSION_COOKIE = '__Host-arcade-session';
const MAX_BODY_BYTES = 131072;

final class ApiError extends RuntimeException
{
    public function __construct(public readonly int $status, public readonly string $errorCode, string $message)
    {
        parent::__construct($message);
    }
}

function respond(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    exit;
}

function invalidInput(string $message): never
{
    throw new ApiError(400, 'INVALID_INPUT', $message);
}

function loadConfig(): array
{
    $path = dirname(__DIR__, 2) . '/arcade-netsons.php';
    if (!is_readable($path)) {
        $path = '/home/actingou/arcade-netsons.php';
    }
    if (!is_readable($path)) {
        throw new RuntimeException('Missing Arcade configuration');
    }
    $config = require $path;
    if (!is_array($config) || !is_array($config['database'] ?? null)) {
        throw new RuntimeException('Invalid Arcade configuration');
    }
    if (!is_string($config['origin'] ?? null) || !preg_match('~\Ahttps://[a-z0-9.-]+(?::[0-9]+)?\z~', $config['origin'])) {
        throw new RuntimeException('Missing or invalid Arcade HTTPS origin');
    }
    return $config;
}

function readRequest(array $config): array
{
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
        header('Allow: POST');
        throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'Metodo non consentito.');
    }

    $https = strtolower($_SERVER['HTTPS'] ?? '');
    $host = strtolower($_SERVER['HTTP_HOST'] ?? '');
    $origin = $config['origin'];
    $originParts = parse_url($origin);
    $requestOrigin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $expectedHost = ($originParts['host'] ?? '') . (isset($originParts['port']) ? ':' . $originParts['port'] : '');
    $sameOrigin = $requestOrigin === $origin
        || ($requestOrigin === '' && ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'same-origin');
    if (!in_array($https, ['1', 'on'], true)
        || $host !== strtolower($expectedHost)
        || !$sameOrigin) {
        throw new ApiError(403, 'ORIGIN_FORBIDDEN', 'Origine della richiesta non consentita.');
    }

    $type = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '', 2)[0]));
    if ($type !== 'application/json') {
        throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Invia i dati in formato JSON.');
    }
    $input = file_get_contents('php://input', length: MAX_BODY_BYTES + 1);
    if ($input === false || strlen($input) > MAX_BODY_BYTES) {
        throw new ApiError(413, 'REQUEST_TOO_LARGE', 'I dati inviati superano la dimensione consentita.');
    }
    try {
        $body = json_decode($input, false, 32, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        invalidInput('I dati inviati non sono validi.');
    }
    if (!$body instanceof stdClass) {
        invalidInput('I dati inviati non sono validi.');
    }
    return get_object_vars($body);
}

function connectDatabase(array $config): PDO
{
    $endpoint = isset($config['socket'])
        ? 'unix_socket=' . $config['socket']
        : 'host=' . ($config['host'] ?? 'localhost') . (isset($config['port']) ? ';port=' . $config['port'] : '');
    $dsn = sprintf('mysql:%s;dbname=%s;charset=utf8mb4', $endpoint, $config['name']);
    return new PDO($dsn, $config['username'], $config['password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_TIMEOUT => 4,
    ]);
}

function query(PDO $db, string $sql, array $params = []): PDOStatement
{
    $statement = $db->prepare($sql);
    $statement->execute($params);
    return $statement;
}

function transaction(PDO $db, callable $work): mixed
{
    for ($attempt = 0; ; $attempt++) {
        $db->beginTransaction();
        try {
            $result = $work();
            $db->commit();
            return $result;
        } catch (Throwable $error) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            if (!$error instanceof PDOException || ($error->errorInfo[1] ?? null) !== 1213 || $attempt >= 2) {
                throw $error;
            }
        }
    }
}

function duplicateKey(PDOException $error): bool
{
    return ($error->errorInfo[1] ?? null) === 1062;
}

function throttle(PDO $db, string $scope, int $maximum, int $seconds = 600): void
{
    $now = time();
    $windowStart = intdiv($now, $seconds) * $seconds;
    $params = [hash('sha256', $scope), $windowStart];
    $attempts = transaction($db, static function () use ($db, $params): int {
        query($db, 'INSERT INTO arcade_rate_limits (scope_hash, window_start) VALUES (?, ?)
                    ON DUPLICATE KEY UPDATE attempts = attempts + 1', $params);
        return (int) query($db, 'SELECT attempts FROM arcade_rate_limits WHERE scope_hash = ? AND window_start = ?', $params)->fetchColumn();
    });
    if ($attempts > $maximum) {
        header('Retry-After: ' . ($windowStart + $seconds - $now));
        throw new ApiError(429, 'RATE_LIMITED', 'Troppi tentativi. Riprova tra poco.');
    }
    if (random_int(1, 100) === 1) {
        query($db, 'DELETE FROM arcade_rate_limits WHERE window_start < ? LIMIT 500', [$now - 86400]);
        query($db, 'DELETE FROM arcade_sessions WHERE expires_at <= UTC_TIMESTAMP() LIMIT 500');
    }
}

function remoteAddress(): string
{
    return $_SERVER['REMOTE_ADDR'] ?? 'unknown';
}
