<?php
// citycode — archivio dei video approvati sull'HOSTING DEL SITO (non su Supabase).
//
// I video di segnalazioni e annunci animali pesano fino a 20 MB: serviti da Supabase consumerebbero
// la banda del piano gratuito a ogni riproduzione. All'approvazione la Edge Function li sposta qui,
// in https://www.esempiopoli.city/video/<tabella>/<id>.<ext>, FUORI da /app/ (il deploy sincronizza
// /app/ e cancellerebbe tutto il resto).
//
// Chi può scrivere: solo chi firma la richiesta con la chiave Ed25519 privata, che esiste soltanto
// nei secret di Supabase (VIDEO_FIRMA_SEGRETA). Qui c'è la chiave pubblica, che non è un segreto.
// Messaggio firmato: "<AZIONE>\n<nome>\n<timestamp>\n<sha256 esadecimale del corpo>", valido 5 minuti.
//
//   GET                              → controllo di funzionamento (nessun dato sui file)
//   PUT  ?nome=segnalazioni/<id>.mp4 → salva il corpo della richiesta (AZIONE = CARICA)
//   POST ?nome=...&azione=elimina    → cancella il file (AZIONE = ELIMINA, corpo vuoto)

declare(strict_types=1);

// ⚠️ METTI QUI LA TUA CHIAVE PUBBLICA Ed25519 (in base64). Si genera in un comando, vedi
// docs/ADATTARE.md: la PRIVATA va nel secret VIDEO_FIRMA_SEGRETA della Edge Function, la
// pubblica sta qui e non è un segreto.
const CHIAVE_PUBBLICA = 'METTI-QUI-LA-TUA-CHIAVE-PUBBLICA-BASE64';
const MAX_BYTE = 21 * 1024 * 1024;
const VALIDITA_FIRMA = 300;
const NOME_VALIDO = '#^(segnalazioni|animali)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp4|mov|webm)$#';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function esci(int $codice, array $dati): void
{
    http_response_code($codice);
    echo json_encode($dati);
    exit;
}

$radice = dirname(__DIR__, 2) . '/video';

/** Crea le cartelle con le regole Apache: niente elenco dei file, niente script, solo video. */
function prepara(string $radice): void
{
    foreach ([$radice, "$radice/segnalazioni", "$radice/animali", "$radice/.in-arrivo"] as $d) {
        if (!is_dir($d) && !mkdir($d, 0755, true) && !is_dir($d)) {
            esci(500, ['ok' => false, 'errore' => 'cartella non creabile']);
        }
    }
    $regole = <<<HTACCESS
Options -Indexes
<FilesMatch "\.(?i:php[0-9]?|phtml|phar|pl|py|cgi|sh|htaccess)$">
  Require all denied
</FilesMatch>
AddType video/mp4 .mp4 .mov
AddType video/webm .webm
<IfModule mod_headers.c>
  Header set Cache-Control "public, max-age=300"
  Header set X-Content-Type-Options "nosniff"
</IfModule>

HTACCESS;
    if (!is_file("$radice/.htaccess")) file_put_contents("$radice/.htaccess", $regole);
    if (!is_file("$radice/.in-arrivo/.htaccess")) file_put_contents("$radice/.in-arrivo/.htaccess", "Require all denied\n");
}

function firmaValida(string $azione, string $nome, string $hash): bool
{
    $ts = $_SERVER['HTTP_X_TS'] ?? '';
    $firma = base64_decode($_SERVER['HTTP_X_FIRMA'] ?? '', true);
    if (!ctype_digit($ts) || abs(time() - (int)$ts) > VALIDITA_FIRMA || $firma === false || strlen($firma) !== 64) {
        return false;
    }
    $messaggio = "$azione\n$nome\n$ts\n$hash";
    return sodium_crypto_sign_verify_detached($firma, $messaggio, base64_decode(CHIAVE_PUBBLICA));
}

/** I primi byte devono essere quelli di un video vero (MP4/MOV o WebM), non un file rinominato. */
function sembraVideo(string $percorso, string $ext): bool
{
    $h = fopen($percorso, 'rb');
    $testa = $h ? (string)fread($h, 12) : '';
    if ($h) fclose($h);
    if ($ext === 'webm') return strncmp($testa, "\x1A\x45\xDF\xA3", 4) === 0;
    return in_array(substr($testa, 4, 4), ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'], true);
}

$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($metodo === 'GET') {
    $scrivibile = is_dir($radice) ? is_writable($radice) : is_writable(dirname($radice));
    esci(200, ['ok' => true, 'firma' => function_exists('sodium_crypto_sign_verify_detached'), 'scrivibile' => $scrivibile]);
}

$nome = (string)($_GET['nome'] ?? '');
if (!preg_match(NOME_VALIDO, $nome, $m)) esci(400, ['ok' => false, 'errore' => 'nome non valido']);
$ext = $m[2];
$destinazione = "$radice/$nome";

if ($metodo === 'POST' && ($_GET['azione'] ?? '') === 'elimina') {
    if (!firmaValida('ELIMINA', $nome, hash('sha256', ''))) esci(403, ['ok' => false, 'errore' => 'firma non valida']);
    if (is_file($destinazione) && !unlink($destinazione)) esci(500, ['ok' => false, 'errore' => 'cancellazione non riuscita']);
    esci(200, ['ok' => true]);
}

if ($metodo !== 'PUT') esci(405, ['ok' => false, 'errore' => 'metodo non ammesso']);

prepara($radice);
$temp = "$radice/.in-arrivo/" . bin2hex(random_bytes(12));
$in = fopen('php://input', 'rb');
$out = fopen($temp, 'wb');
if (!$in || !$out) esci(500, ['ok' => false, 'errore' => 'lettura non riuscita']);
$byte = stream_copy_to_stream($in, $out, MAX_BYTE + 1);
fclose($in);
fclose($out);

$scarta = function (int $codice, string $errore) use ($temp): void {
    @unlink($temp);
    esci($codice, ['ok' => false, 'errore' => $errore]);
};
if ($byte === false || $byte === 0) $scarta(400, 'corpo vuoto');
if ($byte > MAX_BYTE) $scarta(413, 'video troppo pesante');
if (!firmaValida('CARICA', $nome, hash_file('sha256', $temp))) $scarta(403, 'firma non valida');
if (!sembraVideo($temp, $ext)) $scarta(415, 'non è un video');
if (!rename($temp, $destinazione)) $scarta(500, 'salvataggio non riuscito');
chmod($destinazione, 0644);

esci(200, ['ok' => true, 'byte' => $byte, 'url' => "https://www.esempiopoli.example/video/$nome"]);
