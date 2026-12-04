<?php

declare(strict_types=1);

// Copy as arcade-netsons.php beside the subdomain's document root.
// Keep the real file outside the public directory and outside version control.
return [
    'origin' => 'https://arcade.example.com', // Use the exact public HTTPS origin, without a trailing slash.
    'database' => [
        'host' => 'localhost',
        'name' => '',
        'username' => '',
        'password' => '',
    ],
    // Store the SHA-256 hash of a fresh random token. An empty value disables the check.
    'preflight_token_sha256' => '',
];
