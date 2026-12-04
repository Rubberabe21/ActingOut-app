CREATE TABLE IF NOT EXISTS arcade_users (
    id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
    username VARCHAR(18) NOT NULL,
    email VARCHAR(180) DEFAULT NULL,
    first_name VARCHAR(80) NOT NULL DEFAULT '',
    last_name VARCHAR(80) NOT NULL DEFAULT '',
    is_anonymous BOOLEAN NOT NULL DEFAULT TRUE,
    avatar VARCHAR(80) NOT NULL DEFAULT '',
    `character` VARCHAR(24) NOT NULL DEFAULT 'tommi.png',
    activity VARCHAR(180) NOT NULL DEFAULT '',
    `role` VARCHAR(180) NOT NULL DEFAULT '',
    games_played BIGINT UNSIGNED NOT NULL DEFAULT 0,
    feedback_invaders BIGINT UNSIGNED NOT NULL DEFAULT 0,
    feedback_invaders_endless BIGINT UNSIGNED NOT NULL DEFAULT 0,
    feedback_invaders_story_completed BOOLEAN NOT NULL DEFAULT FALSE,
    cyber_run BIGINT UNSIGNED NOT NULL DEFAULT 0,
    pixel_punch BIGINT UNSIGNED NOT NULL DEFAULT 0,
    deadline_drive BIGINT UNSIGNED NOT NULL DEFAULT 0,
    UNIQUE KEY arcade_email (email)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS arcade_sessions (
    token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
    user_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    expires_at DATETIME NOT NULL,
    KEY arcade_session_expiry (expires_at),
    CONSTRAINT arcade_sessions_user FOREIGN KEY (user_id) REFERENCES arcade_users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS arcade_story_saves (
    user_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    game VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    save_data JSON NOT NULL,
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (user_id, game),
    CONSTRAINT arcade_story_user FOREIGN KEY (user_id) REFERENCES arcade_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS arcade_score_events (
    user_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    event_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    PRIMARY KEY (user_id, event_id),
    CONSTRAINT arcade_score_events_user FOREIGN KEY (user_id) REFERENCES arcade_users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS arcade_advice (
    user_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    advice_date DATE NOT NULL,
    advice_text VARCHAR(180) NOT NULL,
    PRIMARY KEY (user_id, advice_date),
    CONSTRAINT arcade_advice_user FOREIGN KEY (user_id) REFERENCES arcade_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS arcade_rate_limits (
    scope_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    window_start BIGINT UNSIGNED NOT NULL,
    attempts INT UNSIGNED NOT NULL DEFAULT 1,
    PRIMARY KEY (scope_hash, window_start),
    KEY arcade_rate_limit_expiry (window_start)
) ENGINE=InnoDB;
