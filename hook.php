<?php
/*
 * AppFamille — « webhook » pour automatisations (Home Assistant, Google Assistant, raccourcis…).
 * Ajoute une couche ou un biberon dans les données partagées, comme si on l'avait noté dans l'app.
 *
 *   POST/GET hook.php?action=diaper&kind=wet|dirty|mixed[&by=Maman][&child=Léa]     (couche ; kind = wet par défaut)
 *   POST/GET hook.php?action=bottle&ml=120[&by=Papa][&child=Léa]                    (biberon)
 *   Le secret se donne dans l'en-tête  X-Token: …  (ou ?token=…).
 *
 * SÉCURITÉ : désactivé tant que le fichier « appfamille-hook-token » n'existe pas à côté du fichier de données.
 * Pour l'activer, créez ce fichier avec votre secret (une longue suite de lettres et chiffres) :
 *   echo "MON-LONG-SECRET" > /share/Web/AppBebe/appfamille-hook-token      (dossier qui contient appbebe-data.php / appfamille-data.php)
 * Compatible PHP 5.6+.
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function out($code, $arr) { http_response_code($code); $arr['app'] = 'appfamille'; echo json_encode($arr, JSON_UNESCAPED_UNICODE); exit; }

// Même fichier de données que api.php
$linked = null;
$parent = dirname(__DIR__);
foreach ((array) @scandir($parent) as $d) {
    $dir = $parent . '/' . $d;
    if (strtolower($d) === 'appbebe' && is_dir($dir) && realpath($dir) !== realpath(__DIR__) && is_file($dir . '/appbebe-data.php')) { $linked = $dir . '/appbebe-data.php'; break; }
}
$dataFile = ($linked && !is_file(__DIR__ . '/no-link-appbebe')) ? $linked : __DIR__ . '/appfamille-data.php';
$tokenFile = dirname($dataFile) . '/appfamille-hook-token';

if (!is_file($tokenFile)) out(403, array('error' => 'disabled', 'help' => 'Créez le fichier appfamille-hook-token pour activer.'));
$secret = trim((string) @file_get_contents($tokenFile));
$given = isset($_SERVER['HTTP_X_TOKEN']) ? $_SERVER['HTTP_X_TOKEN'] : (isset($_REQUEST['token']) ? $_REQUEST['token'] : '');
if (strlen($secret) < 8 || !hash_equals($secret, (string) $given)) { usleep(400000); out(401, array('error' => 'unauthorized')); }

$action = isset($_REQUEST['action']) ? $_REQUEST['action'] : '';
$by = isset($_REQUEST['by']) && in_array($_REQUEST['by'], array('Maman', 'Papa', 'Nounou'), true) ? $_REQUEST['by'] : 'Maman';
$childName = isset($_REQUEST['child']) ? trim($_REQUEST['child']) : '';

$fp = @fopen($dataFile, 'c+');
if (!$fp) out(500, array('error' => 'not_writable'));
flock($fp, LOCK_EX);
rewind($fp);
$raw = stream_get_contents($fp);
$parts = $raw === '' || $raw === false ? array() : explode("\n", $raw, 3);
if (count($parts) < 3) { flock($fp, LOCK_UN); out(409, array('error' => 'no_data', 'help' => 'Ouvrez l’application une fois pour créer les données.')); }
$rev = (int) $parts[1];
$data = json_decode($parts[2], true);
if (!is_array($data) || empty($data['children'])) { flock($fp, LOCK_UN); out(409, array('error' => 'no_child')); }

$child = $data['children'][0];
if ($childName !== '') foreach ($data['children'] as $c) if (isset($c['name']) && mb_strtolower($c['name'], 'UTF-8') === mb_strtolower($childName, 'UTF-8')) { $child = $c; break; }

$ev = array('id' => base_convert((string) round(microtime(true) * 1000), 10, 36) . substr(md5(uniqid('', true)), 0, 6), 'by' => $by, 'at' => (int) round(microtime(true) * 1000), 'childId' => $child['id']);
if ($action === 'diaper') {
    $kind = isset($_REQUEST['kind']) ? $_REQUEST['kind'] : 'wet';
    $map = array('wet' => 'mouillée', 'dirty' => 'sale', 'mixed' => 'mixte');
    if (!isset($map[$kind])) { flock($fp, LOCK_UN); out(400, array('error' => 'kind', 'help' => 'wet, dirty ou mixed')); }
    $ev['type'] = 'diaper'; $ev['kind'] = $kind;
    $text = 'Couche ' . $map[$kind] . ' notée pour ' . $child['name'];
} elseif ($action === 'bottle') {
    $ml = isset($_REQUEST['ml']) ? (int) $_REQUEST['ml'] : 0;
    if ($ml < 10 || $ml > 500) { flock($fp, LOCK_UN); out(400, array('error' => 'ml', 'help' => 'entre 10 et 500')); }
    $ev['type'] = 'feed'; $ev['kind'] = 'bottle'; $ev['ml'] = $ml;
    $text = 'Biberon de ' . $ml . ' ml noté pour ' . $child['name'];
} else {
    flock($fp, LOCK_UN); out(400, array('error' => 'action', 'help' => 'diaper ou bottle'));
}
if (!isset($data['events']) || !is_array($data['events'])) $data['events'] = array();
$data['events'][] = $ev;
$json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
ftruncate($fp, 0); rewind($fp);
$ok = fwrite($fp, "<?php http_response_code(403); exit; ?>\n" . ($rev + 1) . "\n" . $json);
fflush($fp); flock($fp, LOCK_UN);
if ($ok === false) out(500, array('error' => 'not_writable'));
out(200, array('ok' => true, 'text' => $text, 'id' => $ev['id']));
