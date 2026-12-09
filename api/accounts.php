<?php

declare(strict_types=1);

const GUEST_SESSION_DAYS = 365;
const ACCOUNT_SESSION_DAYS = 30;
const DEFAULT_AVATAR = 'assets/avatars/testa1.png';
const CHARACTERS = [
    'tommi.png', 'giampa.png', 'bretto.png', 'dave.png', 'tobi.png', 'rabe.png',
    'giulia.png', 'laura.png', 'guido.png', 'iris.png', 'tosatto.png', 'rache.png',
];

function publicUser(array $user): array
{
    $account = $user['email'] !== null;
    [$character, $customCharacter] = studioWardrobe($user['character']);
    return [
        'id' => $user['id'],
        'username' => $user['username'],
        'email' => $user['email'] ?? '',
        'firstName' => $user['first_name'],
        'lastName' => $user['last_name'],
        'isAnonymous' => (bool) $user['is_anonymous'],
        'account' => $account,
        'guest' => !$account,
        'avatar' => $user['avatar'] ?: DEFAULT_AVATAR,
        'character' => $character,
        'customCharacter' => $customCharacter,
        'activity' => $user['activity'],
        'role' => $user['role'],
        'stats' => publicStats($user),
    ];
}

function currentSession(PDO $db): ?array
{
    $token = $_COOKIE[SESSION_COOKIE] ?? null;
    if (!is_string($token) || !preg_match('/\A[0-9a-f]{64}\z/', $token)) {
        return null;
    }

    $hash = hash('sha256', $token);
    $user = query($db, 'SELECT u.*, TIMESTAMPDIFF(DAY, UTC_TIMESTAMP(), s.expires_at) AS session_days_left
                        FROM arcade_sessions s JOIN arcade_users u ON u.id = s.user_id
                        WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP()', [$hash])->fetch();
    return $user ? ['user' => $user, 'token' => $token, 'hash' => $hash] : null;
}

function sessionUser(PDO $db, ?array $session): array
{
    if (!$session) {
        return createGuestSession($db);
    }

    $user = $session['user'];
    $days = $user['email'] === null ? GUEST_SESSION_DAYS : ACCOUNT_SESSION_DAYS;
    if ((int) $user['session_days_left'] < $days - 7) {
        $expires = time() + $days * 86400;
        $updated = query($db, 'UPDATE arcade_sessions SET expires_at = ? WHERE token_hash = ?', [gmdate('Y-m-d H:i:s', $expires), $session['hash']]);
        if ($updated->rowCount() > 0) {
            writeCookie($session['token'], $expires);
        }
    }
    return $user;
}

function requireActor(?array $session, array $body = []): array
{
    if (!$session) {
        throw new ApiError(401, 'SESSION_REQUIRED', 'Sessione scaduta. Ricarica la pagina.');
    }
    $user = $session['user'];
    if (array_key_exists('expectedUserId', $body) && $body['expectedUserId'] !== $user['id']) {
        throw new ApiError(409, 'IDENTITY_CHANGED', 'Il giocatore attivo è cambiato. Ricarica la pagina.');
    }
    return $user;
}

function lockUser(PDO $db, string $userId): array|false
{
    return query($db, 'SELECT * FROM arcade_users WHERE id = ? FOR UPDATE', [$userId])->fetch();
}

function lockSessionUser(PDO $db, ?array $session, array $body = []): array
{
    $actor = requireActor($session, $body);
    $user = lockUser($db, $actor['id']);
    if (!$user || !query($db, 'SELECT 1 FROM arcade_sessions
                               WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP() FOR UPDATE', [$session['hash']])->fetchColumn()) {
        throw new ApiError(401, 'SESSION_REQUIRED', 'Sessione scaduta. Ricarica la pagina.');
    }
    return $user;
}

function insertGuest(PDO $db): array
{
    $id = bin2hex(random_bytes(16));
    $username = 'GUEST_' . strtoupper(bin2hex(random_bytes(6)));
    query($db, 'INSERT INTO arcade_users (id, username) VALUES (?, ?)', [$id, $username]);
    return lockUser($db, $id);
}

function insertSession(PDO $db, array $user): array
{
    $token = bin2hex(random_bytes(32));
    $days = $user['email'] === null ? GUEST_SESSION_DAYS : ACCOUNT_SESSION_DAYS;
    $expires = time() + $days * 86400;
    query($db, 'INSERT INTO arcade_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
        [hash('sha256', $token), $user['id'], gmdate('Y-m-d H:i:s', $expires)]);
    return [$token, $expires];
}

function writeCookie(string $token, int $expires): void
{
    setcookie(SESSION_COOKIE, $token, [
        'expires' => $expires,
        'path' => '/',
        'secure' => true,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

function createGuestSession(PDO $db, ?array $oldSession = null): array
{
    if ($oldSession === null) {
        throttle($db, 'guest:' . remoteAddress(), 120);
    }
    [$user, $cookie] = transaction($db, static function () use ($db, $oldSession): array {
        if ($oldSession !== null) {
            lockSessionUser($db, $oldSession);
            query($db, 'DELETE FROM arcade_sessions WHERE token_hash = ?', [$oldSession['hash']]);
        }
        $user = insertGuest($db);
        return [$user, insertSession($db, $user)];
    });
    writeCookie(...$cookie);
    return $user;
}

function textInput(mixed $value, int $limit, string $message, bool $required = false): string
{
    if (!is_string($value)) {
        invalidInput($message);
    }
    $text = trim($value);
    if (($required && $text === '') || preg_match('/\p{Cc}/u', $text)
        || !preg_match('/\A.{0,' . $limit . '}\z/u', $text)) {
        invalidInput($message);
    }
    return $text;
}

function emailInput(mixed $value): string
{
    $email = strtolower(textInput($value, 180, 'Inserisci un indirizzo email valido.', true));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        invalidInput('Inserisci un indirizzo email valido.');
    }
    return $email;
}

function usernameInput(mixed $value): string
{
    return textInput($value, 18, 'Inserisci un nome di massimo 18 caratteri.', true);
}

function avatarInput(mixed $value): string
{
    if (!is_string($value) || !preg_match('~\Aassets/avatars/testa(?:[1-9]|[1-9][0-9]|10[0-2])\.png\z~', $value)) {
        invalidInput('Avatar non valido.');
    }
    return $value;
}

// Existing rows contain a filename. A preset can also keep the player's saved
// custom design ("iris.png|v1-0000000"), within the existing VARCHAR(24).
function studioWardrobe(string $stored): array
{
    [$active, $saved] = array_pad(explode('|', $stored, 2), 2, null);
    return [$active, str_starts_with($active, 'v1-') ? $active : $saved];
}

function characterInput(mixed $value, string $previous): string
{
    if (is_string($value) && preg_match('/\Av1-[0-9a-f]{3}[0-7][0-9]{2}[0-9a-f]\z/', $value)) {
        return $value;
    }
    if (!in_array($value, CHARACTERS, true)) {
        invalidInput('Personaggio non valido.');
    }
    [, $saved] = studioWardrobe($previous);
    return $saved === null ? $value : $value . '|' . $saved;
}

function personalDetails(array $body, array $user = []): array
{
    $first = textInput($body['firstName'] ?? $user['first_name'] ?? '', 80, 'Nome non valido.');
    $last = textInput($body['lastName'] ?? $user['last_name'] ?? '', 80, 'Cognome non valido.');
    $anonymous = $body['isAnonymous'] ?? ($first === '' && $last === '');
    if (!is_bool($anonymous)) {
        invalidInput('Impostazione di anonimato non valida.');
    }
    if (!$anonymous && ($first === '' || $last === '')) {
        invalidInput('Inserisci sia il nome sia il cognome oppure scegli di restare anonimo.');
    }
    return [
        'first_name' => $anonymous ? '' : $first,
        'last_name' => $anonymous ? '' : $last,
        'is_anonymous' => (int) $anonymous,
    ];
}

function profileConflict(PDOException $error): never
{
    if (duplicateKey($error) && str_contains($error->errorInfo[2] ?? '', 'arcade_email')) {
        throw new ApiError(409, 'EMAIL_IN_USE', 'Email già utilizzata.');
    }
    throw $error;
}

function registerAccount(PDO $db, ?array $session, array $body): array
{
    throttle($db, 'register:' . remoteAddress(), 40);
    $email = emailInput($body['email'] ?? null);
    $username = usernameInput($body['username'] ?? null);
    $person = personalDetails($body);

    try {
        [$user, $cookie] = transaction($db, static function () use ($db, $session, $body, $email, $username, $person): array {
            $user = $session === null ? insertGuest($db) : lockSessionUser($db, $session);
            if ($user['email'] !== null) {
                throw new ApiError(409, 'ACCOUNT_ACTIVE', 'Esci dal tuo account prima di registrarne un altro.');
            }
            $avatar = avatarInput($body['avatar'] ?? ($user['avatar'] ?: DEFAULT_AVATAR));
            $character = array_key_exists('character', $body)
                ? characterInput($body['character'], $user['character'])
                : $user['character'];
            query($db, 'UPDATE arcade_users
                        SET username = ?, email = ?, first_name = ?, last_name = ?,
                            is_anonymous = ?, avatar = ?, `character` = ?
                        WHERE id = ?',
                [$username, $email, $person['first_name'], $person['last_name'], $person['is_anonymous'], $avatar, $character, $user['id']]);
            query($db, 'DELETE FROM arcade_sessions WHERE user_id = ?', [$user['id']]);
            $account = lockUser($db, $user['id']);
            return [$account, insertSession($db, $account)];
        });
    } catch (PDOException $error) {
        profileConflict($error);
    }
    writeCookie(...$cookie);
    return ['user' => publicUser($user)];
}

function logIn(PDO $db, ?array $session, array $body): array
{
    $email = emailInput($body['email'] ?? null);
    throttle($db, 'login-ip:' . remoteAddress(), 80);
    throttle($db, 'login-email:' . $email, 12);

    [$user, $cookie, $mergedGuestId] = transaction($db, static function () use ($db, $session, $email): array {
        $user = query($db, 'SELECT * FROM arcade_users WHERE email = ? FOR UPDATE', [$email])->fetch();
        if (!$user) {
            throw new ApiError(401, 'INVALID_CREDENTIALS', 'Nessun account associato a questa email.');
        }
        $mergedGuestId = null;
        if ($session !== null) {
            if ($session['user']['email'] === null) {
                $guest = lockUser($db, $session['user']['id']);
                if ($guest && $guest['email'] === null
                    && query($db, 'SELECT 1 FROM arcade_sessions WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP() FOR UPDATE',
                        [$session['hash']])->fetchColumn()) {
                    [$accountCharacter, $accountCustom] = studioWardrobe($user['character']);
                    [, $guestCustom] = studioWardrobe($guest['character']);
                    if ($accountCustom === null && $guestCustom !== null) {
                        $wardrobe = $guest['character'] === $guestCustom ? $guestCustom : characterInput($accountCharacter, $guestCustom);
                        query($db, 'UPDATE arcade_users SET `character` = ? WHERE id = ?', [$wardrobe, $user['id']]);
                    }
                    mergeGuestProgress($db, $user['id'], $guest['id']);
                    $mergedGuestId = $guest['id'];
                    $user = lockUser($db, $user['id']);
                }
            }
            query($db, 'DELETE FROM arcade_sessions WHERE token_hash = ?', [$session['hash']]);
        }
        return [$user, insertSession($db, $user), $mergedGuestId];
    });
    writeCookie(...$cookie);
    return ['user' => publicUser($user), 'mergedGuestId' => $mergedGuestId];
}

function logOut(PDO $db, ?array $session): array
{
    if ($session !== null && $session['user']['email'] === null) {
        return ['user' => publicUser(sessionUser($db, $session))];
    }
    return ['user' => publicUser(createGuestSession($db, $session))];
}

function updateAccount(PDO $db, ?array $session, array $body): array
{
    try {
        $user = transaction($db, static function () use ($db, $session, $body): array {
            $user = lockSessionUser($db, $session, $body);
            $changes = [];
            if (array_key_exists('character', $body)) {
                $changes['character'] = characterInput($body['character'], $user['character']);
            }
            if ($user['email'] === null) {
                if (array_diff(array_keys($body), ['character', 'expectedUserId'])) {
                    throw new ApiError(403, 'ACCOUNT_REQUIRED', 'Accedi per modificare il profilo.');
                }
            } else {
                if (array_key_exists('email', $body)) {
                    $changes['email'] = emailInput($body['email']);
                }
                if (array_key_exists('username', $body)) {
                    $changes['username'] = usernameInput($body['username']);
                }
                if (array_key_exists('avatar', $body)) {
                    $changes['avatar'] = avatarInput($body['avatar']);
                }
                foreach (['role', 'activity'] as $field) {
                    if (array_key_exists($field, $body)) {
                        $changes[$field] = textInput($body[$field], 180, 'Valore del profilo non valido.');
                    }
                }
                if (array_intersect(['firstName', 'lastName', 'isAnonymous'], array_keys($body))) {
                    $changes += personalDetails($body, $user);
                }
            }
            if ($changes === []) {
                invalidInput('Nessuna modifica da salvare.');
            }
            $assignments = array_map(static fn(string $column): string => "`$column` = ?", array_keys($changes));
            query($db, 'UPDATE arcade_users SET ' . implode(', ', $assignments) . ' WHERE id = ?',
                [...array_values($changes), $user['id']]);
            return array_replace($user, $changes);
        });
    } catch (PDOException $error) {
        profileConflict($error);
    }
    return ['user' => publicUser($user)];
}
