<?php
/*
 * AppFamille — album photo de la famille (hors discussion), stocké sur le NAS.
 * Photos en qualité d'origine (jamais recompressées), aperçus légers générés si l'extension GD est disponible.
 *
 * GET  album.php                         → {"photos":[…],"last":N}
 * GET  album.php?img=NOM[&dl=1&fn=…]     → fichier image (dl : en téléchargement)
 * GET  album.php?zip=1&ids=1,2,3         → archive ZIP des originaux (ids vide : tout ce qui est « à imprimer »)
 * POST album.php?photo=1&by=…&name=…&album=…   (corps = fichier image brut)  → ajoute une photo
 * POST album.php {action: update|delete|printed|from_chat, …}                 → modifie / supprime / vide la liste d'impression / copie une photo de la discussion
 *
 * Fichiers : appfamille-album.php (un JSON par ligne, protégé) + dossier appfamille-album-img/, à côté du fichier de données.
 * Compatible PHP 5.6+.
 */

header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

$linked = null;
$parent = dirname(__DIR__);
foreach ((array) @scandir($parent) as $d) {
    $dir = $parent . '/' . $d;
    if (strtolower($d) === 'appbebe' && is_dir($dir) && realpath($dir) !== realpath(__DIR__) && is_file($dir . '/appbebe-data.php')) { $linked = $dir; break; }
}
$base = ($linked && !is_file(__DIR__ . '/no-link-appbebe')) ? $linked : __DIR__;
define('ALBUM_FILE', $base . '/appfamille-album.php');
define('IMG_DIR', $base . '/appfamille-album-img');
define('CHAT_IMG_DIR', $base . '/appfamille-chat-img');
define('GUARD', "<?php http_response_code(403); exit; ?>\n");

function reply($code, $arr) {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    $arr['app'] = 'appfamille';
    echo json_encode($arr);
    exit;
}
function to_bytes($v) {
    $v = trim((string) $v); if ($v === '') return 0;
    $n = (float) $v; $u = strtolower(substr($v, -1));
    if ($u === 'g') $n *= 1024 * 1024 * 1024; elseif ($u === 'm') $n *= 1024 * 1024; elseif ($u === 'k') $n *= 1024;
    return (int) $n;
}
/** Version réduite en JPEG (côté le plus long = $max px), orientation EXIF respectée. Sans GD : false (on affichera l'original). */
function make_thumb($bin, $dest, $max, $quality) {
    if (!function_exists('imagecreatefromstring') || !function_exists('imagejpeg')) return false;
    $im = @imagecreatefromstring($bin);
    if (!$im) return false;
    $w = imagesx($im); $h = imagesy($im);
    if (function_exists('exif_read_data') && function_exists('imagerotate')) {
        $tmp = tempnam(sys_get_temp_dir(), 'af'); file_put_contents($tmp, $bin);
        $ex = @exif_read_data($tmp); @unlink($tmp);
        $o = is_array($ex) && isset($ex['Orientation']) ? (int) $ex['Orientation'] : 1;
        $deg = $o === 3 ? 180 : ($o === 6 ? -90 : ($o === 8 ? 90 : 0));
        if ($deg) { $r = @imagerotate($im, $deg, 0); if ($r) { imagedestroy($im); $im = $r; $w = imagesx($im); $h = imagesy($im); } }
    }
    $k = min(1, $max / max($w, $h));
    $nw = max(1, (int) round($w * $k)); $nh = max(1, (int) round($h * $k));
    $out = imagecreatetruecolor($nw, $nh);
    imagefill($out, 0, 0, imagecolorallocate($out, 255, 255, 255));
    imagecopyresampled($out, $im, 0, 0, 0, 0, $nw, $nh, $w, $h);
    $ok = @imagejpeg($out, $dest, $quality);
    imagedestroy($im); imagedestroy($out);
    return $ok;
}
function load_photos($fp) {
    rewind($fp);
    $raw = stream_get_contents($fp);
    $out = array();
    if ($raw === false || $raw === '') return $out;
    $lines = explode("\n", $raw);
    array_shift($lines);
    foreach ($lines as $l) { if ($l === '') continue; $m = json_decode($l, true); if (is_array($m) && isset($m['id'])) $out[] = $m; }
    return $out;
}
function save_photos($fp, $photos) {
    $raw = GUARD;
    foreach ($photos as $m) $raw .= json_encode($m) . "\n";
    ftruncate($fp, 0); rewind($fp);
    $ok = fwrite($fp, $raw); fflush($fp);
    return $ok !== false;
}
function rm_files($m) {
    foreach (array('img', 'thumb', 'small') as $k) if (isset($m[$k])) @unlink(IMG_DIR . '/' . basename($m[$k]));
}
function clean_name($s, $n) { return substr(preg_replace('/[^\w.\- ()]/u', '_', (string) $s), 0, $n); }

$types = array('image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/gif' => 'gif', 'image/heic' => 'heic', 'image/heif' => 'heic');
$mimes = array('jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'gif' => 'image/gif', 'heic' => 'image/heic');

// Fichier image
if (isset($_GET['img'])) {
    $name = basename($_GET['img']);
    $path = IMG_DIR . '/' . $name;
    if (!preg_match('/^[a-z0-9_]+\.(jpg|png|webp|gif|heic)$/', $name) || !is_file($path)) { http_response_code(404); exit; }
    header('Content-Type: ' . $mimes[strtolower(pathinfo($name, PATHINFO_EXTENSION))]);
    if (isset($_GET['dl'])) header('Content-Disposition: attachment; filename="' . (isset($_GET['fn']) ? clean_name($_GET['fn'], 80) : $name) . '"');
    header('Cache-Control: public, max-age=31536000');
    header('Content-Length: ' . filesize($path));
    readfile($path);
    exit;
}

$fp = @fopen(ALBUM_FILE, 'c+');
if (!$fp) reply(500, array('error' => 'not_writable'));
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    flock($fp, LOCK_SH);
    $photos = load_photos($fp);
    flock($fp, LOCK_UN);
    if (isset($_GET['zip'])) {
        if (!class_exists('ZipArchive')) reply(501, array('error' => 'no_zip'));
        $ids = isset($_GET['ids']) && $_GET['ids'] !== '' ? array_map('intval', explode(',', $_GET['ids'])) : null;
        $tmp = tempnam(sys_get_temp_dir(), 'afz');
        $zip = new ZipArchive();
        if ($zip->open($tmp, ZipArchive::OVERWRITE) !== true) reply(500, array('error' => 'zip'));
        $n = 0; $used = array();
        foreach ($photos as $p) {
            $take = $ids === null ? (isset($p['print']) && (int) $p['print'] > 0) : in_array((int) $p['id'], $ids);
            if (!$take || !is_file(IMG_DIR . '/' . basename($p['img']))) continue;
            $label = isset($p['fname']) && $p['fname'] !== '' ? $p['fname'] : $p['img'];
            $copies = isset($p['print']) && (int) $p['print'] > 1 && $ids === null ? '_x' . (int) $p['print'] : '';
            $nm = sprintf('%03d_', ++$n) . preg_replace('/(\.[^.]+)$/', $copies . '$1', $label);
            $zip->addFile(IMG_DIR . '/' . basename($p['img']), $nm);
        }
        $zip->close();
        if ($n === 0) { @unlink($tmp); reply(404, array('error' => 'empty')); }
        header('Content-Type: application/zip');
        header('Content-Disposition: attachment; filename="photos-a-imprimer.zip"');
        header('Content-Length: ' . filesize($tmp));
        readfile($tmp); @unlink($tmp);
        exit;
    }
    $last = count($photos) ? $photos[count($photos) - 1]['id'] : 0;
    reply(200, array('photos' => array_reverse($photos), 'last' => $last));
}

if ($method === 'POST') {
    if (isset($_GET['photo'])) {
        $ct = isset($_SERVER['CONTENT_TYPE']) ? strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'])[0])) : '';
        if (!isset($types[$ct])) reply(415, array('error' => 'type'));
        $limit = to_bytes(ini_get('post_max_size'));
        $len = isset($_SERVER['CONTENT_LENGTH']) ? (int) $_SERVER['CONTENT_LENGTH'] : 0;
        if ($len > 100 * 1024 * 1024 || ($limit > 0 && $len > $limit)) reply(413, array('error' => 'too_big', 'limit' => $limit));
        $bin = file_get_contents('php://input');
        if ($bin === false || strlen($bin) === 0) reply(413, array('error' => 'too_big', 'limit' => $limit));
        if (!is_dir(IMG_DIR)) @mkdir(IMG_DIR, 0755, true);
        $stem = date('Ymd') . '_' . bin2hex(openssl_random_pseudo_bytes(6));
        $name = $stem . '.' . $types[$ct];
        if (@file_put_contents(IMG_DIR . '/' . $name, $bin) === false) reply(500, array('error' => 'not_writable'));
        $m = array('by' => clean_name(isset($_GET['by']) ? $_GET['by'] : '', 30), 'at' => time() * 1000, 'img' => $name, 'size' => strlen($bin), 'album' => clean_name(isset($_GET['album']) && $_GET['album'] !== '' ? $_GET['album'] : 'Général', 40));
        if (isset($_GET['name'])) $m['fname'] = clean_name($_GET['name'], 80);
        if (make_thumb($bin, IMG_DIR . '/' . $stem . '_t.jpg', 1800, 88)) $m['thumb'] = $stem . '_t.jpg';
        if (make_thumb($bin, IMG_DIR . '/' . $stem . '_s.jpg', 480, 82)) $m['small'] = $stem . '_s.jpg';
        flock($fp, LOCK_EX);
        $photos = load_photos($fp);
        $m['id'] = count($photos) ? $photos[count($photos) - 1]['id'] + 1 : 1;
        $photos[] = $m;
        $ok = save_photos($fp, $photos);
        flock($fp, LOCK_UN);
        if (!$ok) reply(500, array('error' => 'not_writable'));
        reply(200, array('photo' => $m));
    }

    $in = json_decode(file_get_contents('php://input'), true);
    if (!is_array($in) || !isset($in['action'])) reply(400, array('error' => 'invalid_json'));
    $act = $in['action'];
    flock($fp, LOCK_EX);
    $photos = load_photos($fp);
    $by = isset($in['by']) ? (string) $in['by'] : '';

    if ($act === 'from_chat') {
        // Copie une photo de la discussion dans l'album (l'original est copié tel quel).
        $src = basename(isset($in['name']) ? (string) $in['name'] : '');
        if (!preg_match('/^[a-z0-9_]+\.(jpg|png|webp|gif|heic)$/', $src) || !is_file(CHAT_IMG_DIR . '/' . $src)) { flock($fp, LOCK_UN); reply(404, array('error' => 'missing')); }
        if (!is_dir(IMG_DIR)) @mkdir(IMG_DIR, 0755, true);
        $ext = strtolower(pathinfo($src, PATHINFO_EXTENSION));
        $stem = date('Ymd') . '_' . bin2hex(openssl_random_pseudo_bytes(6));
        $bin = file_get_contents(CHAT_IMG_DIR . '/' . $src);
        if (!@copy(CHAT_IMG_DIR . '/' . $src, IMG_DIR . '/' . $stem . '.' . $ext)) { flock($fp, LOCK_UN); reply(500, array('error' => 'not_writable')); }
        $m = array('by' => clean_name($by, 30), 'at' => time() * 1000, 'img' => $stem . '.' . $ext, 'size' => strlen($bin), 'album' => clean_name(isset($in['album']) && $in['album'] !== '' ? $in['album'] : 'Général', 40));
        if (isset($in['fname'])) $m['fname'] = clean_name($in['fname'], 80);
        if (make_thumb($bin, IMG_DIR . '/' . $stem . '_t.jpg', 1800, 88)) $m['thumb'] = $stem . '_t.jpg';
        if (make_thumb($bin, IMG_DIR . '/' . $stem . '_s.jpg', 480, 82)) $m['small'] = $stem . '_s.jpg';
        $m['id'] = count($photos) ? $photos[count($photos) - 1]['id'] + 1 : 1;
        $photos[] = $m;
        $ok = save_photos($fp, $photos); flock($fp, LOCK_UN);
        if (!$ok) reply(500, array('error' => 'not_writable'));
        reply(200, array('photo' => $m));
    }

    $changed = 0; $gone = array(); $keep = array();
    foreach ($photos as $p) {
        $id = (int) $p['id'];
        if ($act === 'update' && isset($in['id']) && $id === (int) $in['id']) {
            if (isset($in['caption'])) $p['caption'] = substr(trim((string) $in['caption']), 0, 200);
            if (isset($in['album'])) $p['album'] = clean_name($in['album'] !== '' ? $in['album'] : 'Général', 40);
            if (isset($in['print'])) $p['print'] = max(0, min(99, (int) $in['print']));
            $changed++;
        } elseif ($act === 'printed') {
            $all = !isset($in['ids']) || !is_array($in['ids']);
            if (isset($p['print']) && (int) $p['print'] > 0 && ($all || in_array($id, array_map('intval', $in['ids'])))) { $p['print'] = 0; $p['printedAt'] = time() * 1000; $changed++; }
        } elseif ($act === 'delete' && isset($in['id']) && $id === (int) $in['id'] && isset($p['by']) && $p['by'] === $by) {
            $gone[] = $p; $changed++; continue;
        }
        $keep[] = $p;
    }
    $ok = $changed ? save_photos($fp, $keep) : true;
    flock($fp, LOCK_UN);
    foreach ($gone as $g) rm_files($g);
    if (!$ok) reply(500, array('error' => 'not_writable'));
    reply(200, array('changed' => $changed));
}

reply(405, array('error' => 'method'));
