<?php
declare(strict_types=1);

// The database holds ciphertext, revisions and hashed capabilities only.
const MAX_BODY = 4194304;
const MAX_STORAGE = 1073741824;
const LIFETIME = 90 * 86400;
function reply(int $code, array $data = []): never {
    http_response_code($code);
    echo json_encode($data, JSON_THROW_ON_ERROR);
    exit;
}
function token(): string {
    return bin2hex(random_bytes(32));
}
function database(): PDO {
    umask(0077);
    $dir = getenv('NOTEPAD_DATA_DIR') ?: dirname(__DIR__) . '/.onlinenotepad-private';
    if (!is_dir($dir) && !mkdir($dir, 0700, true) && !is_dir($dir)) throw new RuntimeException();
    $path = realpath($dir);
    $root = realpath(($_SERVER['DOCUMENT_ROOT'] ?? '') ?: __DIR__);
    if (!$path || !$root || str_starts_with($path.'/', $root.'/')) throw new RuntimeException();
    $db = new PDO('sqlite:'.$path.'/notes.sqlite', null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 4,
    ]);
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() === 1) return $db;
    $db->exec('PRAGMA journal_mode=WAL');
    $db->beginTransaction();
    $db->exec('CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY, owner TEXT NOT NULL, live INTEGER NOT NULL,
        revision INTEGER NOT NULL, expires INTEGER NOT NULL, payload TEXT NOT NULL, bytes INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS expiry ON documents(expires);
    CREATE TABLE IF NOT EXISTS limits (client TEXT PRIMARY KEY, window INTEGER, requests INTEGER, bytes INTEGER);
    CREATE TABLE IF NOT EXISTS usage (id INTEGER PRIMARY KEY, total INTEGER NOT NULL);
    INSERT OR IGNORE INTO usage SELECT 1, COALESCE(SUM(bytes),0) FROM documents;
    CREATE TRIGGER IF NOT EXISTS new_document AFTER INSERT ON documents
        BEGIN UPDATE usage SET total=total+NEW.bytes; END;
    CREATE TRIGGER IF NOT EXISTS update_document AFTER UPDATE OF bytes ON documents
        BEGIN UPDATE usage SET total=total+NEW.bytes-OLD.bytes; END;
    CREATE TRIGGER IF NOT EXISTS delete_document AFTER DELETE ON documents
        BEGIN UPDATE usage SET total=total-OLD.bytes; END;
    PRAGMA user_version=1');
    $db->commit();
    return $db;
}
function query(PDO $db, string $sql, array $args = []): PDOStatement {
    $stmt = $db->prepare($sql);
    $stmt->execute($args);
    return $stmt;
}
function purge(PDO $db, int $now): void {
    query($db, 'DELETE FROM documents WHERE expires <= ?', [$now]);
    query($db, 'DELETE FROM limits WHERE window < ?', [$now - 3600]);
}
ini_set('display_errors', '0');
header('Content-Type: application/json');
header('Cache-Control: private, no-store');
header('X-Content-Type-Options: nosniff');
try {
    if (PHP_SAPI === 'cli') {
        if (($argv[1] ?? '') !== 'purge') exit(1);
        purge(database(), time());
        exit;
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') reply(405);
    if (($_SERVER['CONTENT_TYPE'] ?? '') !== 'application/json' ||
        !in_array($_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'same-origin', ['same-origin','none'], true)) reply(403);
    $raw = file_get_contents('php://input', false, null, 0, MAX_BODY + 1);
    if (strlen($raw) > MAX_BODY) reply(413);
    $input = json_decode($raw, true, 4);
    $action = $input['action'] ?? null;
    if (!in_array($action, ['create','read','write','delete'], true)) reply(400);
    $key = $action === 'create' ? token() : ($input['key'] ?? '');
    if (!is_string($key) || !preg_match('/^[a-f0-9]{64}$/D', $key)) reply(400);
    $id = hash('sha256', $key);
    $revision = $input['revision'] ?? 0;
    if (!is_int($revision) || $revision < 0) reply(400);
    $now = time();
    $db = database();
    if ($action === 'read') {
        $row = query($db, 'SELECT revision, live, expires, CASE WHEN revision > CAST(? AS INTEGER) THEN payload END AS payload
            FROM documents WHERE id=? AND expires>?', [$revision, $id, $now])->fetch(PDO::FETCH_ASSOC);
        if (!$row) reply(404);
        reply(200, $row);
    }
    if ($action === 'delete') {
        $owner = $input['owner'] ?? '';
        if (!is_string($owner) || !query($db, 'DELETE FROM documents WHERE id=? AND owner=?',
            [$id, hash('sha256', $owner)])->rowCount()) reply(404);
        reply(200);
    }
    $payload = $input['payload'] ?? '';
    if (!is_string($payload) || !preg_match('/^v1\.[\w-]{22}\.[\w-]{16}\.[\w-]{22,}$/D', $payload)) reply(400);
    $size = strlen($payload);
    $ttl = $input['ttl'] ?? 0;
    if (!in_array($ttl, [0,3600,86400,604800], true)) reply(400);
    $db->exec('BEGIN IMMEDIATE');
    $client = hash('sha256', $_SERVER['REMOTE_ADDR'].'|'.intdiv($now,3600));
    $created = (int)($action === 'create');
    query($db, 'INSERT INTO limits VALUES (?, ?, ?, ?) ON CONFLICT(client) DO UPDATE SET
        requests=requests+excluded.requests, bytes=bytes+excluded.bytes', [$client,$now,$created,$size]);
    $usage = query($db, 'SELECT requests, bytes FROM limits WHERE client=?', [$client])->fetch();
    if ($usage['requests'] > 120 || $usage['bytes'] > 268435456) reply(429);
    if ($created) {
        purge($db, $now);
        $owner = token();
        $expires = $now + ($ttl ?: LIFETIME);
        query($db, 'INSERT INTO documents VALUES (?, ?, ?, 1, ?, ?, ?)',
            [$id,hash('sha256',$owner),(int)($ttl === 0),$expires,$payload,$size]);
        $response = compact('key','owner','expires') + ['revision'=>1];
    } else {
        $expires = $now + LIFETIME;
        $changed = query($db, 'UPDATE documents SET revision=revision+1, payload=?, bytes=?, expires=?
            WHERE id=? AND revision=? AND live=1 AND expires>?', [$payload,$size,$expires,$id,$revision,$now]);
        if (!$changed->rowCount()) reply(409);
        $response = ['revision'=>$revision+1,'expires'=>$expires];
    }
    if ($db->query('SELECT total FROM usage WHERE id=1')->fetchColumn() > MAX_STORAGE) reply(507);
    $db->exec('COMMIT');
    reply(200, $response);
} catch (Throwable $e) {
    if (PHP_SAPI === 'cli') exit(1);
    reply(503);
}
