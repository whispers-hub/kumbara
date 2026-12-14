"""Kumbara eşitleme sunucusu: iki telefondaki Kumbara'yı aynı verilerle buluşturur.

Yalnızca Python'un kendi kütüphanelerini kullanır (3.9+). Veriler data\\kumbara.db dosyasında durur.
Telefonlar her kaydın en son hâlini gönderir; aynı kayıt iki yerde değiştiyse sonra değiştirilen kazanır.

    python kumbara_sync.py                 sunucuyu bu pencerede çalıştırır (127.0.0.1:8795)
    python kumbara_sync.py --keep-alive    kapanırsa kendiliğinden yeniden açar
    python kumbara_sync.py --durdur        çalışan sunucuyu kapatır
    python kumbara_sync.py --yeni-kod      erişim kodunu yeniler (telefonlara yeniden girilir)
    python kumbara_sync.py --kod           erişim kodunu gösterir
    python kumbara_sync.py --telegram      Telegram hatırlatma botunu kurar (BotFather anahtarını sorar)
    python kumbara_sync.py --telegram-kapat Telegram hatırlatmalarını kapatır

Telefonlar sunucuya HTTPS ile ulaşmalı (uygulama https sayfasında çalışıyor). Bunun en kolay yolu
Tailscale Funnel: `tailscale funnel --bg 8795` (README'de adım adım).
"""

import argparse
import hmac
import json
import os
import re
import secrets
import sqlite3
import subprocess
import sys
import threading
import time
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlsplit

import hatirlatma

HERE = os.path.dirname(os.path.abspath(__file__))
VERSION = 1
DEFAULT_PORT = 8795
TABLES = {'transactions', 'installments', 'recurring', 'categories', 'accounts', 'templates', 'debts', 'goals', 'warranties', 'settings'}
ORIGINS = {
    'https://whispers-hub.github.io',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:4173',
    'http://127.0.0.1:4173',
}
MAX_BODY = 8 * 1024 * 1024
MAX_CHANGES = 1000
PAGE = 1000
MAX_PHOTO = 2 * 1024 * 1024
PHOTO_ID = re.compile(r'^[A-Za-z0-9_-]{1,80}$')
PHOTO_KEEP = 24 * 3600  # hiçbir kaydın kullanmadığı fotoğraf bir gün sonra silinir


def log(msg):
    print(f'{datetime.now():%Y-%m-%d %H:%M:%S} {msg}', flush=True)


class Store:
    """Her kaydın son hâli. `seq` her yazışta artar; telefonlar `since` ile kaçırdıklarını ister."""

    def __init__(self, path):
        self.lock = threading.Lock()
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.execute('PRAGMA journal_mode=WAL')
        self.db.execute(
            'CREATE TABLE IF NOT EXISTS records (tbl TEXT NOT NULL, id TEXT NOT NULL, data TEXT, u INTEGER NOT NULL, '
            'seq INTEGER NOT NULL, PRIMARY KEY (tbl, id))'
        )
        self.db.execute('CREATE INDEX IF NOT EXISTS records_seq ON records (seq)')
        self.db.commit()
        self.seq = self.db.execute('SELECT COALESCE(MAX(seq), 0) FROM records').fetchone()[0]

    def info(self):
        with self.lock:
            n = self.db.execute('SELECT COUNT(*) FROM records WHERE data IS NOT NULL').fetchone()[0]
            return {'records': n, 'seq': self.seq}

    def changes(self, since, limit=PAGE):
        with self.lock:
            rows = self.db.execute(
                'SELECT tbl, id, data, u, seq FROM records WHERE seq > ? ORDER BY seq LIMIT ?', (since, limit + 1)
            ).fetchall()
        more = len(rows) > limit
        rows = rows[:limit]
        return {
            'changes': [{'t': t, 'id': i, 'd': json.loads(d) if d is not None else None, 'u': u} for t, i, d, u, _ in rows],
            'seq': rows[-1][4] if rows else since,
            'more': more,
        }

    def load_tables(self, names):
        """Hatırlatmalar için tabloların son hâli; ayarlar {anahtar: değer} olarak."""
        out = {n: [] for n in names}
        with self.lock:
            rows = self.db.execute(
                f'SELECT tbl, data FROM records WHERE data IS NOT NULL AND tbl IN ({",".join("?" * len(names))})', list(names)
            ).fetchall()
        for t, d in rows:
            out[t].append(json.loads(d))
        if 'settings' in out:
            out['settings'] = {s.get('key'): s.get('value') for s in out['settings'] if isinstance(s, dict)}
        return out

    def get(self, tbl, rid):
        """Tek kaydın son hâli; silinmişse ya da yoksa None."""
        with self.lock:
            row = self.db.execute('SELECT data FROM records WHERE tbl = ? AND id = ?', (tbl, rid)).fetchone()
        return json.loads(row[0]) if row and row[0] is not None else None

    def photo_refs(self):
        refs = set()
        tables = self.load_tables(['transactions', 'warranties'])
        for t in tables['transactions'] + tables['warranties']:
            if isinstance(t.get('photo'), str):
                refs.add(t['photo'])
        return refs

    def apply(self, changes):
        """Yeni ya da daha yeni olanları yazar; sunucudaki daha yeniyse onu geri döner (telefon onu alır)."""
        rejected = []
        written = 0
        with self.lock:
            for c in changes:
                row = self.db.execute('SELECT data, u FROM records WHERE tbl = ? AND id = ?', (c['t'], c['id'])).fetchone()
                if row and row[1] > c['u']:
                    rejected.append({'t': c['t'], 'id': c['id'], 'd': json.loads(row[0]) if row[0] is not None else None, 'u': row[1]})
                    continue
                self.seq += 1
                data = None if c['d'] is None else json.dumps(c['d'], ensure_ascii=False, separators=(',', ':'))
                self.db.execute(
                    'INSERT OR REPLACE INTO records (tbl, id, data, u, seq) VALUES (?, ?, ?, ?, ?)',
                    (c['t'], c['id'], data, c['u'], self.seq),
                )
                written += 1
            self.db.commit()
            return {'seq': self.seq, 'written': written, 'rejected': rejected}


def valid_change(c):
    return (
        isinstance(c, dict)
        and c.get('t') in TABLES
        and isinstance(c.get('id'), str)
        and 0 < len(c['id']) <= 200
        and isinstance(c.get('u'), (int, float))
        and not isinstance(c.get('u'), bool)
        and (c.get('d') is None or isinstance(c.get('d'), dict))
    )


def prune_photos(store, photos_dir, keep=PHOTO_KEEP, now=None):
    """Silinen kayıtların fotoğraflarını atar. Yeni yüklenenlere, kaydı henüz gelmemiş olabilir diye, bir gün dokunmaz."""
    if not os.path.isdir(photos_dir):
        return 0
    refs = store.photo_refs()
    limit = (now or time.time()) - keep
    removed = 0
    for name in os.listdir(photos_dir):
        path = os.path.join(photos_dir, name)
        if name.endswith('.jpg') and name[:-4] not in refs and os.path.getmtime(path) < limit:
            os.remove(path)
            removed += 1
    return removed


def read_or_create_token(data_dir, renew=False):
    path = os.path.join(data_dir, 'erisim_kodu.txt')
    if not renew and os.path.exists(path):
        with open(path, encoding='utf-8') as f:
            token = f.read().strip()
        if len(token) >= 16:
            return token
    token = secrets.token_urlsafe(18)
    os.makedirs(data_dir, exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(token + '\n')
    return token


def make_handler(store, token, extra_origins=(), photos_dir=None, telegram=None):
    origins = ORIGINS | set(extra_origins)

    def photo_file(path):
        pid = unquote(path[len('/api/photos/'):])
        return os.path.join(photos_dir, pid + '.jpg') if photos_dir and PHOTO_ID.match(pid) else None

    class Handler(BaseHTTPRequestHandler):
        server_version = 'KumbaraSync'
        sys_version = ''

        def log_message(self, fmt, *args):
            pass

        def cors(self):
            origin = self.headers.get('Origin')
            if origin in origins:
                self.send_header('Access-Control-Allow-Origin', origin)
                self.send_header('Vary', 'Origin')

        def reply(self, code, body):
            raw = json.dumps(body, ensure_ascii=False).encode('utf-8')
            self.send_response(code)
            self.cors()
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(raw)))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            self.wfile.write(raw)

        def authorized(self):
            given = self.headers.get('Authorization', '')
            if given.startswith('Bearer ') and hmac.compare_digest(given[7:].encode(), token.encode()):
                return True
            time.sleep(0.5)
            self.reply(401, {'error': 'Erişim kodu yanlış'})
            return False

        def read_body(self, limit):
            """Gövdeyi okur; boş ya da çok büyükse hata yanıtını kendisi verir ve None döner."""
            try:
                length = int(self.headers.get('Content-Length') or 0)
            except ValueError:
                length = -1
            if length <= 0 or length > limit:
                self.reply(413 if length > limit else 400, {'error': 'Gövde boş ya da çok büyük'})
                return None
            return self.rfile.read(length)

        def do_OPTIONS(self):
            self.send_response(204)
            self.cors()
            self.send_header('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Authorization, Content-Type')
            self.send_header('Access-Control-Max-Age', '86400')
            self.end_headers()

        def do_GET(self):
            url = urlsplit(self.path)
            if url.path in ('/', '/api/status'):
                if url.path == '/':
                    raw = 'Kumbara eşitleme sunucusu çalışıyor.'.encode('utf-8')
                    self.send_response(200)
                    self.send_header('Content-Type', 'text/plain; charset=utf-8')
                    self.send_header('Content-Length', str(len(raw)))
                    self.end_headers()
                    self.wfile.write(raw)
                    return
                return self.reply(200, {'app': 'kumbara-sync', 'version': VERSION})
            if url.path == '/api/info':
                if self.authorized():
                    self.reply(200, store.info())
                return
            if url.path == '/api/changes':
                if not self.authorized():
                    return
                try:
                    since = int(parse_qs(url.query).get('since', ['0'])[0])
                except ValueError:
                    return self.reply(400, {'error': 'since sayı olmalı'})
                return self.reply(200, store.changes(max(0, since)))
            if url.path == '/api/telegram':
                if self.authorized():
                    self.reply(200, telegram.status() if telegram else {'configured': False})
                return
            if url.path.startswith('/api/photos/'):
                if not self.authorized():
                    return
                f = photo_file(url.path)
                if not f or not os.path.exists(f):
                    return self.reply(404, {'error': 'Fotoğraf yok'})
                with open(f, 'rb') as fh:
                    raw = fh.read()
                self.send_response(200)
                self.cors()
                self.send_header('Content-Type', 'image/jpeg')
                self.send_header('Content-Length', str(len(raw)))
                self.send_header('Cache-Control', 'private, max-age=31536000, immutable')
                self.end_headers()
                self.wfile.write(raw)
                return
            self.reply(404, {'error': 'Bulunamadı'})

        def do_PUT(self):
            path = urlsplit(self.path).path
            if not path.startswith('/api/photos/'):
                return self.reply(404, {'error': 'Bulunamadı'})
            if not self.authorized():
                return
            f = photo_file(path)
            if not f:
                return self.reply(400, {'error': 'Geçersiz fotoğraf kimliği'})
            raw = self.read_body(MAX_PHOTO)
            if raw is None:
                return
            if not raw.startswith(b'\xff\xd8\xff'):
                return self.reply(400, {'error': 'Yalnızca JPEG fotoğraf kabul edilir'})
            os.makedirs(photos_dir, exist_ok=True)
            tmp = f + '.tmp'
            with open(tmp, 'wb') as fh:
                fh.write(raw)
            os.replace(tmp, f)
            self.reply(200, {'ok': True})

        def post_telegram(self):
            if not self.authorized():
                return
            raw = self.read_body(10_000)
            if raw is None:
                return
            if not telegram:
                return self.reply(404, {'error': 'Telegram kapalı'})
            try:
                body = json.loads(raw.decode('utf-8'))
                if not isinstance(body, dict):
                    raise ValueError('Geçersiz istek')
                self.reply(200, telegram.update(body))
            except ValueError as e:
                self.reply(400, {'error': str(e)})
            except hatirlatma.TelegramError as e:
                self.reply(502, {'error': str(e)})

        def do_POST(self):
            if urlsplit(self.path).path == '/api/telegram':
                return self.post_telegram()
            if urlsplit(self.path).path != '/api/changes':
                return self.reply(404, {'error': 'Bulunamadı'})
            if not self.authorized():
                return
            try:
                length = int(self.headers.get('Content-Length') or 0)
            except ValueError:
                length = -1
            if length <= 0 or length > MAX_BODY:
                return self.reply(413 if length > MAX_BODY else 400, {'error': 'Gövde boş ya da çok büyük'})
            try:
                body = json.loads(self.rfile.read(length).decode('utf-8'))
                changes = body['changes']
            except (ValueError, KeyError, TypeError):
                return self.reply(400, {'error': 'Geçersiz JSON'})
            if not isinstance(changes, list) or len(changes) > MAX_CHANGES or not all(valid_change(c) for c in changes):
                return self.reply(400, {'error': 'Geçersiz değişiklik listesi'})
            res = store.apply(changes)
            log(f'{len(changes)} değişiklik geldi, {res["written"]} yazıldı, {len(res["rejected"])} eskiydi')
            self.reply(200, {'seq': res['seq'], 'rejected': res['rejected']})

    return Handler


# ---------------------------------------------------------------- çalıştırma

def setup_log_file():
    path = os.path.join(HERE, 'kumbara_sync.log')
    if os.path.exists(path) and os.path.getsize(path) > 5 * 1024 * 1024:
        os.replace(path, path + '.1')
    f = open(path, 'a', encoding='utf-8', buffering=1)
    sys.stdout = sys.stderr = f


def keep_alive(argv):
    args = [sys.executable, '-u', os.path.abspath(__file__)] + [a for a in argv if a not in ('--keep-alive', '--log')]
    if '--log' in argv:
        setup_log_file()
    env = dict(os.environ, PYTHONIOENCODING='utf-8')
    while True:
        log('Sunucu başlatılıyor')
        try:
            code = subprocess.call(args, stdout=sys.stdout, stderr=sys.stderr, env=env)
        except KeyboardInterrupt:
            return 2
        if code in (0, 2):
            log(f'Sunucu durdu (kod {code})')
            return code
        log(f'Sunucu beklenmedik şekilde kapandı (kod {code}), 10 sn sonra yeniden açılıyor')
        time.sleep(10)


def request_stop(data_dir):
    os.makedirs(data_dir, exist_ok=True)
    path = os.path.join(data_dir, 'DURDUR')
    with open(path, 'w', encoding='utf-8') as f:
        f.write(str(time.time()))
    for _ in range(20):
        time.sleep(0.5)
        if not os.path.exists(path):
            print('Sunucu durdu.')
            return 0
    os.remove(path)
    print('Çalışan sunucu bulunamadı (zaten kapalı olabilir).')
    return 1


def maintenance(store, photos_dir, stop):
    """Açılıştan bir dakika sonra ve her 6 saatte bir kullanılmayan fotoğrafları temizler."""
    wait = 60
    while not stop.wait(wait):
        wait = 6 * 3600
        try:
            n = prune_photos(store, photos_dir)
            if n:
                log(f'{n} kullanılmayan fotoğraf silindi')
        except OSError as e:
            log(f'Fotoğraf temizliği yapılamadı: {e}')


def setup_telegram(data_dir, off=False):
    token = read_or_create_token(data_dir)
    tg = hatirlatma.Telegram(data_dir, lambda: {}, token)
    if off:
        tg.disable()
        print('Telegram hatırlatmaları kapatıldı. Yeniden açmak için telegram_kur.bat.')
        return 0
    print('Telegram\'da @BotFather ile bir bot oluştur (/newbot), verdiği anahtarı (token) buraya yapıştır.')
    bot_token = input('Bot anahtarı: ').strip()
    if not re.match(r'^\d+:[A-Za-z0-9_-]{30,}$', bot_token):
        print('Bu bir bot anahtarına benzemiyor (örnek: 123456789:AAH...). Yeniden dene.')
        return 1
    try:
        bot = tg.setup(bot_token)
    except hatirlatma.TelegramError as e:
        print(f'Anahtar denenemedi: {e}')
        return 1
    print(f'Bot hazır: @{bot}')
    print('Şimdi ikiniz de telefonda Kumbara > Diğer > Ortak kullanım > Telegram hatırlatmaları > "Telegram\'a katıl" düğmesine dokunun.')
    print(f'Ya da bu bağlantıyı açın: {tg.status()["link"]}')
    print('Sunucu çalışıyorsa yeniden başlatmana gerek yok; en geç bir dakikada devreye girer.')
    return 0


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    for s in (sys.stdout, sys.stderr):
        if hasattr(s, 'reconfigure'):
            s.reconfigure(errors='replace')
    ap = argparse.ArgumentParser(description='Kumbara eşitleme sunucusu')
    ap.add_argument('--port', type=int, default=DEFAULT_PORT)
    ap.add_argument('--host', default='127.0.0.1', help='Tailscale Funnel için 127.0.0.1 yeterli')
    ap.add_argument('--data', default=os.path.join(HERE, 'data'))
    ap.add_argument('--origin', action='append', default=[], help='İzin verilecek ek uygulama adresi')
    ap.add_argument('--keep-alive', action='store_true')
    ap.add_argument('--log', action='store_true')
    ap.add_argument('--durdur', action='store_true')
    ap.add_argument('--yeni-kod', dest='renew', action='store_true')
    ap.add_argument('--kod', action='store_true')
    ap.add_argument('--telegram', action='store_true')
    ap.add_argument('--telegram-kapat', dest='telegram_off', action='store_true')
    a = ap.parse_args(argv)

    if a.durdur:
        return request_stop(a.data)
    if a.keep_alive:
        return keep_alive(argv)
    if a.telegram or a.telegram_off:
        return setup_telegram(a.data, off=a.telegram_off)
    if a.renew or a.kod:
        token = read_or_create_token(a.data, renew=a.renew)
        print(('Yeni erişim kodu: ' if a.renew else 'Erişim kodu: ') + token)
        if a.renew:
            print('Çalışan sunucu varsa yeniden başlat; telefonlarda Diğer > Ortak kullanım bölümünden yeni kodu gir.')
        return 0
    if a.log:
        setup_log_file()

    os.makedirs(a.data, exist_ok=True)
    first = not os.path.exists(os.path.join(a.data, 'erisim_kodu.txt'))
    token = read_or_create_token(a.data)
    store = Store(os.path.join(a.data, 'kumbara.db'))
    photos_dir = os.path.join(a.data, 'photos')
    telegram = hatirlatma.Telegram(a.data, lambda: store.load_tables(hatirlatma.TABLES), token, log=log, store=store, photos_dir=photos_dir)
    stop_file = os.path.join(a.data, 'DURDUR')
    if os.path.exists(stop_file):
        os.remove(stop_file)
    try:
        httpd = ThreadingHTTPServer((a.host, a.port), make_handler(store, token, a.origin, photos_dir, telegram))
    except OSError as e:
        log(f'{a.port} portu açılamadı: {e}. Sunucu zaten çalışıyor olabilir.')
        return 2
    httpd.daemon_threads = True
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    stop = threading.Event()
    threading.Thread(target=telegram.run, args=(stop,), daemon=True).start()
    threading.Thread(target=maintenance, args=(store, photos_dir, stop), daemon=True).start()
    if telegram.status()['configured']:
        log(f'Telegram hatırlatmaları açık (@{telegram.status()["bot"]})')
    log(f'Kumbara eşitleme sunucusu http://{a.host}:{a.port} adresinde çalışıyor. {store.info()["records"]} kayıt var.')
    if first:
        log(f'Erişim kodu oluşturuldu: {token}  (data\\erisim_kodu.txt dosyasında da yazılı)')
    try:
        while not os.path.exists(stop_file):
            time.sleep(1)
    except KeyboardInterrupt:
        stop.set()
        httpd.shutdown()
        return 2
    stop.set()
    os.remove(stop_file)
    httpd.shutdown()
    log('Durdurma isteğiyle kapandı')
    return 0


if __name__ == '__main__':
    sys.exit(main())
