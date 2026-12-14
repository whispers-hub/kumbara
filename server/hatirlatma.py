"""Telegram hatırlatmaları: sunucudaki Kumbara verilerinden günü gelen ve yaklaşan ödemeleri yazar.

Bot anahtarı (token) yalnızca data\\telegram.json dosyasında durur; koda ya da GitHub'a girmez.
Eşler bota uygulamadaki "Telegram'a katıl" bağlantısıyla (/start <eşleşme kodu>) katılır. Eşleşme kodu
erişim kodundan türetilir; erişim kodu yenilenince eski bağlantı da geçersiz olur.

Hesaplar uygulamadakilerle aynıdır (src/lib/recurring.ts, installments.ts, statement.ts).
"""

import calendar
import hashlib
import hmac
import html
import json
import os
import threading
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone

TR = timezone(timedelta(hours=3))  # Türkiye 2016'dan beri yaz saatine geçmiyor
API = 'https://api.telegram.org/bot{token}/{method}'
LEAD = (0, 1, 3)  # günlük mesajda: bugün, yarın, 3 gün sonra
LATE = (1, 3, 7)  # gecikenler: 1, 3 ve 7 gün geçince bir kez daha
DEFAULT_HOUR = 9
LAST_HOUR = 22  # sunucu geç açılırsa bu saatten sonra o günün mesajı atılmaz
MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']
MONTHS_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara']
DAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar']
TABLES = ('recurring', 'transactions', 'installments', 'accounts', 'debts', 'settings')


class TelegramError(Exception):
    pass


def now_tr():
    return datetime.now(TR)


# ---------------------------------------------------------------- tarih ve tutar

def add_months(m, n):
    y, mo = map(int, m.split('-'))
    t = y * 12 + mo - 1 + n
    return f'{t // 12}-{t % 12 + 1:02d}'


def month_diff(a, b):
    y1, m1 = map(int, a.split('-'))
    y2, m2 = map(int, b.split('-'))
    return (y2 - y1) * 12 + (m2 - m1)


def date_in_month(m, day):
    y, mo = map(int, m.split('-'))
    return date(y, mo, min(max(int(day or 1), 1), calendar.monthrange(y, mo)[1]))


def month_of(d):
    return d.strftime('%Y-%m')


def parse_date(s):
    return date.fromisoformat(str(s)[:10])


def month_of_ms(ms):
    return datetime.fromtimestamp((ms or 0) / 1000, TR).strftime('%Y-%m')


def format_tl(kurus):
    k = int(round(kurus))
    whole, frac = divmod(abs(k), 100)
    body = f'{whole:,}'.replace(',', '.') + (f',{frac:02d}' if frac else '')
    return ('−' if k < 0 else '') + body + ' ₺'


def short_date(d):
    return f'{d.day} {MONTHS_SHORT[d.month - 1]}'


def day_name(d):
    return f'{d.day} {MONTHS[d.month - 1]} {DAYS[d.weekday()]}'


# ---------------------------------------------------------------- uygulamanın hesapları

def due_in_month(r, m):
    every = r.get('every') or 1
    if every <= 1 or not r.get('anchor'):
        return True
    d = month_diff(r['anchor'], m)
    return d >= 0 and d % every == 0


def _amount_at(total, count, i):
    base = total // count
    return base + (1 if i < total - base * count else 0)


def occurrences(inst):
    """(ay, sıra, tutar, erken_kapama) listesi; uygulamadaki occurrences() ile aynı."""
    count, total, start, close = int(inst['count']), int(inst['total']), inst['startMonth'], inst.get('closedMonth')
    k = month_diff(start, close) if close else count
    if close and k < 0:
        return [(close, 1, total, True)]
    out = [(add_months(start, i), i + 1, _amount_at(total, count, i), False) for i in range(min(k, count))]
    if close and k < count:
        out.append((close, k + 1, sum(_amount_at(total, count, k + j) for j in range(count - k)), True))
    return out


def statement_of(acc, cutoff_month):
    cd = acc.get('cutoffDay') or 1
    cutoff = date_in_month(cutoff_month, cd)
    start = date_in_month(add_months(cutoff_month, -1), cd) + timedelta(days=1)
    dd = acc.get('dueDay')
    due = date_in_month(cutoff_month if dd > cd else add_months(cutoff_month, 1), dd) if dd else None
    return start, cutoff, due


def last_closed_month(acc, today):
    m = month_of(today)
    return m if date_in_month(m, acc.get('cutoffDay') or 1) < today else add_months(m, -1)


def statement_total(acc_id, start, end, txs, insts):
    total = 0
    for t in txs:
        if t.get('accountId') == acc_id and start <= parse_date(t['date']) <= end:
            total += -t['amount'] if t.get('type') == 'income' else t['amount']
    for i in insts:
        if i.get('accountId') != acc_id:
            continue
        day = int(i['date'][8:10])
        total += sum(a for m, _, a, _ in occurrences(i) if start <= date_in_month(m, day) <= end)
    return total


def collect(data, today):
    """Bugünden bir ay öncesiyle bir hafta sonrası arasında günü gelen, ödendi denmemiş kalemler.
    Her kalem: date, title, amount (kuruş ya da None), note, late_ok (gecikince hatırlatılsın mı)."""
    lo, hi = today - timedelta(days=31), today + timedelta(days=7)
    cur = month_of(today)
    months = [add_months(cur, -1), cur, add_months(cur, 1)]
    txs, insts, settings = data['transactions'], data['installments'], data['settings']
    accounts = {a.get('id'): a for a in data['accounts']}
    paid = {(t.get('recurringId'), t.get('recurringMonth')) for t in txs if t.get('recurringId')}
    items = []

    for r in data['recurring']:
        if not r.get('active') or r.get('type') == 'income':
            continue
        for m in months:
            d = date_in_month(m, r.get('day'))
            if not lo <= d <= hi or not due_in_month(r, m) or month_of_ms(r.get('createdAt')) > m or (r.get('id'), m) in paid:
                continue
            auto = bool(r.get('autoFrom')) and d.isoformat() >= r['autoFrom']
            items.append({'date': d, 'title': r.get('title') or 'Düzenli ödeme', 'amount': r.get('amount'),
                          'note': 'otomatik kaydedilir' if auto else '', 'late_ok': not auto})

    # Kredi kartıyla alınan taksitler kart ekstresinin içinde ödenir; ayrıca hatırlatılmaz.
    for i in insts:
        if (accounts.get(i.get('accountId')) or {}).get('kind') == 'credit':
            continue
        day, done = int(i['date'][8:10]), set(i.get('paidMonths') or [])
        for m, idx, amount, closing in occurrences(i):
            d = date_in_month(m, day)
            if m < cur or m in done or not lo <= d <= hi:
                continue
            what = 'erken kapama' if closing else f'taksit {idx}/{i["count"]}'
            items.append({'date': d, 'title': f'{i.get("title") or "Taksit"} ({what})', 'amount': amount, 'note': '', 'late_ok': True})

    for acc in data['accounts']:
        if acc.get('kind') != 'credit' or acc.get('hidden') or not acc.get('dueDay'):
            continue
        if acc.get('cutoffDay'):
            start, cutoff, due = statement_of(acc, last_closed_month(acc, today))
            if settings.get(f'stmt:{acc.get("id")}:{cutoff.isoformat()}') or not lo <= due <= hi:
                continue
            total = statement_total(acc.get('id'), start, cutoff, txs, insts)
            if total > 0:
                items.append({'date': due, 'title': f'{acc.get("name")} ekstresi', 'amount': total, 'note': 'son ödeme', 'late_ok': True})
        else:
            # Kesim günü girilmemiş kartın ödendiği bilinmez: yalnızca gün yaklaşırken söylenir.
            for m in months:
                d = date_in_month(m, acc['dueDay'])
                if today <= d <= hi:
                    items.append({'date': d, 'title': f'{acc.get("name")} son ödeme günü', 'amount': None, 'note': '', 'late_ok': False})

    for debt in data['debts']:
        left = (debt.get('amount') or 0) - sum(p.get('amount') or 0 for p in debt.get('payments') or [])
        if not debt.get('due') or left <= 0:
            continue
        d = parse_date(debt['due'])
        if lo <= d <= hi:
            who = debt.get('who') or ''
            title = f'Borç ödemesi · {who}' if debt.get('kind') == 'borrowed' else f'Alacak · {who} ödeyecek'
            items.append({'date': d, 'title': title, 'amount': left, 'note': '', 'late_ok': True})

    items.sort(key=lambda x: (x['date'], x['title']))
    return items


def pick(items, today, full=False):
    """Günlük mesaja girecekler (3/1/0 gün kala, 1/3/7 gün gecikince); `full` ise önümüzdeki hafta ve tüm gecikenler."""
    out = []
    for it in items:
        n = (it['date'] - today).days
        if n >= 0:
            ok = n <= 7 if full else n in LEAD
        else:
            ok = it['late_ok'] and (full or -n in LATE)
        if ok:
            out.append(dict(it, days=n))
    return out


def format_message(picked, today, title='Kumbara'):
    e = lambda s: html.escape(str(s), quote=False)

    def line(it):
        s = f'• {e(it["title"])}'
        if it.get('amount'):
            s += f' — <b>{format_tl(it["amount"])}</b>'
        if it.get('note'):
            s += f' <i>({e(it["note"])})</i>'
        return s

    parts = [f'🐷 <b>{e(title)}</b> · {day_name(today)}']
    late = [it for it in picked if it['days'] < 0]
    for n in sorted({it['days'] for it in picked if it['days'] >= 0}):
        d = today + timedelta(days=n)
        head = 'Bugün' if n == 0 else 'Yarın' if n == 1 else f'{day_name(d)} ({n} gün sonra)'
        parts.append(f'<b>{head}</b>\n' + '\n'.join(line(it) for it in picked if it['days'] == n))
    if late:
        rows = [f'{line(it)} · {short_date(it["date"])}, {-it["days"]} gün geçti' for it in late]
        parts.append('<b>Gecikenler</b>\n' + '\n'.join(rows))
    parts.append('Ödediysen Kumbara\'da işaretle; bir daha hatırlatmam.')
    return '\n\n'.join(parts)


# ---------------------------------------------------------------- bot

def call_api(token, method, payload, timeout=20):
    req = urllib.request.Request(API.format(token=token, method=method), data=json.dumps(payload).encode('utf-8'),
                                 headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            res = json.loads(r.read().decode('utf-8'))
    except urllib.error.HTTPError as ex:
        try:
            res = json.loads(ex.read().decode('utf-8'))
        except ValueError:
            raise TelegramError(f'Telegram hata verdi ({ex.code})') from None
    except (urllib.error.URLError, OSError, ValueError) as ex:
        raise TelegramError(f"Telegram'a ulaşılamadı ({ex.__class__.__name__})") from None
    if not res.get('ok'):
        raise TelegramError(res.get('description') or 'Telegram hata verdi')
    return res.get('result')


JOIN_HINT = ('Katılmak için telefonda Kumbara › Diğer › Ortak kullanım › Telegram hatırlatmaları bölümündeki '
             '“Telegram\'a katıl” düğmesine dokun.')
HELP = ('Her gün saat {hour}:00\'da o günün ve yaklaşan ödemelerin listesini yazarım.\n\n'
        '/bugun – önümüzdeki 7 gün ve gecikenler\n/durdur – hatırlatmaları kapat')


class Telegram:
    """Bot ayarları data\\telegram.json'da: token, bot adı, saat, katılan sohbetler, son gönderim günü."""

    def __init__(self, data_dir, load_data, access_token, log=print, api=call_api):
        self.path = os.path.join(data_dir, 'telegram.json')
        self.load_data = load_data
        self.access_token = access_token
        self.log = log
        self.api = api
        self.lock = threading.RLock()
        self.retry_at = None

    # -------- ayar dosyası

    def config(self):
        try:
            with open(self.path, encoding='utf-8') as f:
                c = json.load(f)
            return c if isinstance(c, dict) else {}
        except (OSError, ValueError):
            return {}

    def modify(self, fn):
        with self.lock:
            cfg = self.config()
            res = fn(cfg)
            tmp = self.path + '.tmp'
            with open(tmp, 'w', encoding='utf-8') as f:
                json.dump(cfg, f, ensure_ascii=False, indent=1)
            os.replace(tmp, self.path)
            return res

    def pair_code(self):
        return hmac.new(self.access_token.encode(), b'kumbara-telegram', hashlib.sha256).hexdigest()[:16]

    def status(self):
        cfg = self.config()
        if not cfg.get('token'):
            return {'configured': False}
        return {
            'configured': True,
            'bot': cfg.get('bot', ''),
            'link': f'https://t.me/{cfg.get("bot", "")}?start={self.pair_code()}',
            'hour': cfg.get('hour', DEFAULT_HOUR),
            'chats': [{'id': c['id'], 'name': c.get('name', '')} for c in cfg.get('chats', [])],
        }

    def setup(self, token):
        """Anahtarı dener (getMe) ve kaydeder. Aynı bot ise katılanlar kalır."""
        me = self.api(token, 'getMe', {})
        try:
            self.api(token, 'deleteWebhook', {})
        except TelegramError:
            pass

        def apply(cfg):
            same = cfg.get('bot_id') == me.get('id')
            cfg.update(token=token, bot=me.get('username', ''), bot_id=me.get('id'), hour=cfg.get('hour', DEFAULT_HOUR),
                       chats=cfg.get('chats', []) if same else [], offset=cfg.get('offset', 0) if same else 0)
        self.modify(apply)
        return me.get('username', '')

    def disable(self):
        if os.path.exists(self.path):
            os.remove(self.path)

    # -------- mesajlar

    def digest(self, today, full=False, title='Kumbara'):
        picked = pick(collect(self.load_data(), today), today, full)
        return format_message(picked, today, title) if picked else None

    def send(self, chat_id, text, cfg=None):
        cfg = cfg or self.config()
        self.api(cfg['token'], 'sendMessage', {'chat_id': chat_id, 'text': text, 'parse_mode': 'HTML', 'disable_web_page_preview': True})

    def broadcast(self, text):
        cfg = self.config()
        sent = 0
        for c in cfg.get('chats', []):
            try:
                self.send(c['id'], text, cfg)
                sent += 1
            except TelegramError as ex:
                self.log(f'Telegram mesajı gönderilemedi ({c.get("name")}): {ex}')
        return sent

    def update(self, body):
        """Uygulamadan gelen istek: saat değiştir, sohbet çıkar, deneme mesajı gönder."""
        hour, remove = body.get('hour'), body.get('remove')
        if hour is not None:
            if not isinstance(hour, int) or isinstance(hour, bool) or not 6 <= hour <= 21:
                raise ValueError('Saat 6 ile 21 arasında olmalı')
            self.modify(lambda c: c.update(hour=hour))
        if remove is not None:
            self.modify(lambda c: c.update(chats=[x for x in c.get('chats', []) if x['id'] != remove]))
        res = self.status()
        if body.get('test'):
            today = now_tr().date()
            text = self.digest(today, full=True, title='Kumbara · deneme') or \
                '🐷 <b>Kumbara · deneme</b>\n\nBağlantı çalışıyor ✓ Önümüzdeki 7 günde ödenecek bir şey görünmüyor.'
            res['sent'] = self.broadcast(text)
        return res

    def handle(self, upd):
        msg = upd.get('message') or {}
        chat, text = msg.get('chat') or {}, (msg.get('text') or '').strip()
        if 'id' not in chat or not text:
            return
        cfg = self.config()
        joined = any(c['id'] == chat['id'] for c in cfg.get('chats', []))
        cmd, _, arg = text.partition(' ')
        cmd = cmd.split('@')[0].lower()
        hour = cfg.get('hour', DEFAULT_HOUR)
        if cmd == '/start' and hmac.compare_digest(arg.strip().encode(), self.pair_code().encode()):
            name = chat.get('first_name') or chat.get('title') or chat.get('username') or str(chat['id'])
            if not joined:
                self.modify(lambda c: c.setdefault('chats', []).append({'id': chat['id'], 'name': name}))
                self.log(f'Telegram: {name} hatırlatmalara katıldı')
            reply = f'Kumbara hatırlatmalarına katıldın ✓\n\n{HELP.format(hour=hour)}'
        elif not joined:
            reply = JOIN_HINT
        elif cmd == '/durdur':
            self.modify(lambda c: c.update(chats=[x for x in c.get('chats', []) if x['id'] != chat['id']]))
            reply = 'Hatırlatmalar kapandı. Yeniden açmak için uygulamadaki “Telegram\'a katıl” düğmesine dokun.'
        elif cmd in ('/bugun', '/bugün', '/yakinda'):
            reply = self.digest(now_tr().date(), full=True) or 'Önümüzdeki 7 günde ödenecek bir şey görünmüyor ✓'
        else:
            reply = HELP.format(hour=hour)
        self.send(chat['id'], reply, self.config())

    def tick(self, now):
        """Saati gelmişse günün mesajını bir kez gönderir. Gönderilen sohbet sayısını döner."""
        cfg = self.config()
        today = now.date().isoformat()
        if not cfg.get('token') or not cfg.get('chats') or cfg.get('last') == today:
            return 0
        if not cfg.get('hour', DEFAULT_HOUR) <= now.hour < LAST_HOUR or (self.retry_at and now < self.retry_at):
            return 0
        text = self.digest(now.date())
        sent = self.broadcast(text) if text else 0
        if text and not sent:
            self.retry_at = now + timedelta(minutes=10)
            return 0
        self.retry_at = None
        self.modify(lambda c: c.update(last=today))
        if sent:
            self.log(f'Telegram: günlük hatırlatma {sent} sohbete gönderildi')
        return sent

    def run(self, stop):
        """Arka planda: mesajları dinler (uzun bekleme), arada günlük gönderimi yoklar."""
        while not stop.is_set():
            cfg = self.config()
            if not cfg.get('token'):
                stop.wait(20)
                continue
            try:
                self.tick(now_tr())
            except Exception as ex:  # noqa: BLE001 - bot sunucuyu düşürmemeli
                self.log(f'Telegram günlük gönderim hatası: {ex}')
            try:
                updates = self.api(cfg['token'], 'getUpdates',
                                   {'offset': cfg.get('offset', 0), 'timeout': 25, 'allowed_updates': ['message']}, timeout=35)
            except TelegramError as ex:
                self.log(f'Telegram: {ex}')
                stop.wait(60)
                continue
            for u in updates or []:
                try:
                    self.handle(u)
                except Exception as ex:  # noqa: BLE001
                    self.log(f'Telegram mesajı işlenemedi: {ex}')
                self.modify(lambda c, n=u.get('update_id', 0) + 1: c.update(offset=max(n, c.get('offset', 0))))
