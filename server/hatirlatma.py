"""Telegram hatırlatmaları: sunucudaki Kumbara verilerinden günü gelen ve yaklaşan ödemeleri yazar.

Bot anahtarı (token) yalnızca data\\telegram.json dosyasında durur; koda ya da GitHub'a girmez.
Eşler bota uygulamadaki "Telegram'a katıl" bağlantısıyla (/start <eşleşme kodu>) katılır. Eşleşme kodu
erişim kodundan türetilir; erişim kodu yenilenince eski bağlantı da geçersiz olur.

Hesaplar uygulamadakilerle aynıdır (src/lib/recurring.ts, installments.ts, statement.ts).
Katılan sohbetten yazılan "market 250" gibi mesajlar kayda, gönderilen fotoğraflar fişe dönüşür (kayit.py).
"""

import calendar
import hashlib
import hmac
import html
import json
import os
import threading
import time
import urllib.error
import uuid
import urllib.request
from datetime import date, datetime, timedelta, timezone

import kayit

TR = timezone(timedelta(hours=3))  # Türkiye 2016'dan beri yaz saatine geçmiyor
API = 'https://api.telegram.org/bot{token}/{method}'
LEAD = (0, 1, 3)  # günlük mesajda: bugün, yarın, 3 gün sonra
LATE = (1, 3, 7)  # gecikenler: 1, 3 ve 7 gün geçince bir kez daha
DEFAULT_HOUR = 9
LAST_HOUR = 22  # sunucu geç açılırsa bu saatten sonra o günün mesajı atılmaz
MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']
MONTHS_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara']
DAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar']
TABLES = ('recurring', 'transactions', 'installments', 'accounts', 'debts', 'settings', 'categories', 'warranties')
WARRANTY_LEAD = (0, 7, 30)  # garantinin bitmesine 30 gün, 7 gün kala ve bittiği gün
PHOTO_MAX = 2 * 1024 * 1024
ATTACH_WINDOW = 15 * 60 * 1000  # açıklamasız fotoğraf, son 15 dakikada girilen kayda eklenir
UNDO_WINDOW = 2 * 24 * 3600 * 1000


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

    for w in data.get('warranties') or []:
        try:
            d = parse_date(w.get('until'))
        except ValueError:
            continue
        if today <= d <= today + timedelta(days=max(WARRANTY_LEAD)):
            items.append({'date': d, 'title': f'{w.get("title") or "Ürün"} garantisi', 'amount': None, 'note': 'garanti bitiyor',
                          'late_ok': False, 'lead': WARRANTY_LEAD})

    items.sort(key=lambda x: (x['date'], x['title']))
    return items


def pick(items, today, full=False):
    """Günlük mesaja girecekler (3/1/0 gün kala, 1/3/7 gün gecikince); `full` ise önümüzdeki hafta ve tüm gecikenler."""
    out = []
    for it in items:
        n = (it['date'] - today).days
        if n >= 0:
            ok = n <= 7 if full else n in it.get('lead', LEAD)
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
    if any(it.get('amount') for it in picked):
        parts.append('Ödediysen Kumbara\'da işaretle; bir daha hatırlatmam.')
    return '\n\n'.join(parts)


def month_message(data, month, so_far=False):
    """Ayın gelir-gider özeti ve en çok harcanan kategoriler. Ayda hiç kayıt yoksa None."""
    income, expense, by_cat = kayit.month_totals(data, month, occurrences)
    if not income and not expense:
        return None
    _, before, _ = kayit.month_totals(data, add_months(month, -1), occurrences)
    names = {c['id']: c.get('name') or 'Diğer' for c in kayit.categories_of(data)}
    e = lambda s: html.escape(str(s), quote=False)
    y, m = map(int, month.split('-'))
    title = f'{MONTHS[m - 1]} {y} özeti' + (' (bugüne kadar)' if so_far else '')
    line = f'Gider: <b>{format_tl(expense)}</b>'
    if before and not so_far:
        pct = round((expense - before) * 100 / before)
        prev = MONTHS[int(add_months(month, -1)[5:]) - 1]
        line += f' ({prev}\'a göre ' + (f'%{pct} fazla)' if pct > 0 else f'%{-pct} az)' if pct < 0 else 'aynı)')
    net = income - expense
    parts = [f'🐷 <b>{e(title)}</b>',
             f'Gelir: <b>{format_tl(income)}</b>\n{line}\n' + ('Kalan' if net >= 0 else 'Açık') + f': <b>{format_tl(abs(net))}</b>']
    top = sorted(by_cat.items(), key=lambda x: -x[1])[:5]
    if top:
        parts.append('<b>En çok harcanan</b>\n' + '\n'.join(f'• {e(names.get(c, "Diğer"))} — {format_tl(a)}' for c, a in top))
    parts.append('Taksitler dahil. Ayrıntılar Kumbara › Raporlar\'da.')
    return '\n\n'.join(parts)


# ---------------------------------------------------------------- bot

def person_names(data):
    s = data.get('settings') or {}
    text = lambda v: v.strip() if isinstance(v, str) and v.strip() else ''
    return {'me': text(s.get('nameMe')) or 'Ben', 'spouse': text(s.get('nameSpouse')) or 'Eşim', 'shared': 'Ortak'}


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


def download_file(token, file_path, limit=PHOTO_MAX, timeout=30):
    url = f'https://api.telegram.org/file/bot{token}/{file_path}'
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            body = r.read(limit + 1)
    except (urllib.error.URLError, OSError) as ex:
        raise TelegramError(f'Fotoğraf indirilemedi ({ex.__class__.__name__})') from None
    if len(body) > limit:
        raise TelegramError('Fotoğraf çok büyük')
    return body


JOIN_HINT = ('Katılmak için telefonda Kumbara › Diğer › Ortak kullanım › Telegram hatırlatmaları bölümündeki '
             '“Telegram\'a katıl” düğmesine dokun.')
HELP = ('Harcamanı yaz, Kumbara\'ya kaydedeyim:\n'
        '• <code>market 250</code>\n• <code>dün benzin 1.250,50 kredi</code>\n• <code>+50000 maaş</code> (gelir)\n'
        'Tarih için “dün” ya da “12.12”, hesap için adını (nakit, kredi…), ortak gider için “ortak” yazabilirsin. '
        'Fiş fotoğrafı gönderirsen son girdiğin kayda eklerim; fotoğrafın açıklamasına “market 250” yazarsan yeni kayıt olur.\n\n'
        'Her gün saat {hour}:00\'da günü gelen ödemeleri, ayın 1\'inde geçen ayın özetini yazarım.\n\n'
        '/bugun – önümüzdeki 7 gün ve gecikenler\n/ozet – bu ayın özeti\n/gecenay – geçen ayın özeti\n'
        '/durdur – hatırlatmaları kapat')
NOT_UNDERSTOOD = ('Tutarı bulamadım. Şöyle yazabilirsin: <code>market 250</code>, <code>dün benzin 1500 kredi</code>, '
                  '<code>+50000 maaş</code>. Yardım için /yardim')


class Telegram:
    """Bot ayarları data\\telegram.json'da: token, bot adı, saat, katılan sohbetler, son gönderim günü."""

    def __init__(self, data_dir, load_data, access_token, log=print, api=call_api, store=None, photos_dir=None, download=download_file):
        self.path = os.path.join(data_dir, 'telegram.json')
        self.store = store  # kayıt yazmak için (kumbara_sync.Store); yoksa bot yalnızca hatırlatır
        self.photos_dir = photos_dir
        self.download = download
        self.clock = now_tr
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

    def send(self, chat_id, text, cfg=None, markup=None):
        cfg = cfg or self.config()
        body = {'chat_id': chat_id, 'text': text, 'parse_mode': 'HTML', 'disable_web_page_preview': True}
        if markup:
            body['reply_markup'] = markup
        self.api(cfg['token'], 'sendMessage', body)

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
        if upd.get('callback_query'):
            return self.on_button(upd['callback_query'])
        msg = upd.get('message') or {}
        chat, text = msg.get('chat') or {}, (msg.get('text') or '').strip()
        media = msg.get('photo') or msg.get('document')
        if 'id' not in chat or not (text or media):
            return
        cfg = self.config()
        joined = any(c['id'] == chat['id'] for c in cfg.get('chats', []))
        cmd, _, arg = text.partition(' ')
        cmd = cmd.split('@')[0].lower()
        hour = cfg.get('hour', DEFAULT_HOUR)
        markup = None
        if media and joined:
            reply, markup = self.on_photo(chat['id'], msg, cfg)
        elif cmd == '/start' and hmac.compare_digest(arg.strip().encode(), self.pair_code().encode()):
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
            reply = self.digest(self.clock().date(), full=True) or 'Önümüzdeki 7 günde ödenecek bir şey görünmüyor ✓'
        elif cmd in ('/ozet', '/özet', '/ay'):
            today = self.clock().date()
            reply = month_message(self.load_data(), month_of(today), so_far=True) or 'Bu ay henüz kayıt yok.'
        elif cmd in ('/gecenay', '/geçenay'):
            prev = add_months(month_of(self.clock().date()), -1)
            reply = month_message(self.load_data(), prev) or 'Geçen ay kayıt yok.'
        elif not cmd.startswith('/') and self.store is not None:
            reply, markup = self.on_record(chat['id'], text)
        else:
            reply = HELP.format(hour=hour)
        self.send(chat['id'], reply, self.config(), markup)

    # -------- kayıt girme

    def chat_entry(self, chat_id):
        return next((c for c in self.config().get('chats', []) if c['id'] == chat_id), {})

    def set_chat(self, chat_id, **kv):
        def fn(cfg):
            for c in cfg.get('chats', []):
                if c['id'] == chat_id:
                    c.update(kv)
        self.modify(fn)

    def write(self, table, rid, d):
        self.store.apply([{'t': table, 'id': rid, 'd': d, 'u': int(time.time() * 1000)}])

    def describe(self, tx, data):
        e = lambda s: html.escape(str(s), quote=False)
        names = {c['id']: c.get('name') for c in kayit.categories_of(data)}
        accs = {a['id']: a.get('name') for a in kayit.accounts_of(data)}
        who = person_names(data).get(tx['person'], '')
        d = parse_date(tx['date'])
        today = self.clock().date()
        day = 'bugün' if d == today else 'dün' if d == today - timedelta(days=1) else short_date(d)
        sign = '+' if tx['type'] == 'income' else '−'
        return (f'<b>{sign}{format_tl(tx["amount"])}</b> {e(tx["note"])}\n'
                f'{e(names.get(tx["categoryId"]) or "Diğer")} · {e(accs.get(tx["accountId"]) or "")} · {day} · {e(who)}')

    def person_buttons(self, data, rid):
        n = person_names(data)
        return [{'text': n['me'], 'callback_data': f'kim:me:{rid}'}, {'text': n['spouse'], 'callback_data': f'kim:spouse:{rid}'},
                {'text': 'Ortak', 'callback_data': f'kim:shared:{rid}'}]

    def on_record(self, chat_id, text, photo=None):
        data = self.load_data()
        entry = self.chat_entry(chat_id)
        tx = kayit.parse_entry(text, self.clock().date(), data, entry.get('person'))
        if not tx:
            return NOT_UNDERSTOOD, None
        now = int(time.time() * 1000)
        tx['createdAt'] = now
        if photo:
            tx['photo'] = photo
        self.write('transactions', tx['id'], tx)
        self.set_chat(chat_id, last={'id': tx['id'], 'at': now})
        kind = 'Gelir' if tx['type'] == 'income' else 'Gider'
        reply = f'✓ {kind} kaydedildi' + (' (fotoğraflı)' if photo else '') + f'\n{self.describe(tx, data)}'
        rows = [[{'text': '↩️ Geri al', 'callback_data': f'geri:{tx["id"]}'}]]
        if not entry.get('person'):
            reply += '\n\nBu sohbetten yazdıkların kimin harcaması olarak girilsin? Bir kez seçmen yeter.'
            rows.insert(0, self.person_buttons(data, tx['id']))
        return reply, {'inline_keyboard': rows}

    def on_photo(self, chat_id, msg, cfg):
        if self.store is None or not self.photos_dir:
            return 'Fotoğraf eklemek için sunucuyu güncelle.', None
        sizes = [p for p in (msg.get('photo') or []) if (p.get('file_size') or 0) <= PHOTO_MAX]
        if not sizes:
            return 'Fişi dosya olarak değil, fotoğraf olarak gönder (ataç › Galeri ya da Kamera).', None
        caption = (msg.get('caption') or '').strip()
        target = None
        if not caption:
            last = self.chat_entry(chat_id).get('last') or {}
            row = self.store.get('transactions', last.get('id', '')) if last else None
            if not row or int(time.time() * 1000) - (last.get('at') or 0) > ATTACH_WINDOW:
                return ('Fotoğrafı hangi kayda ekleyeceğimi bilemedim. Önce kaydı yaz (ör. <code>market 250</code>), '
                        'sonra fotoğrafı gönder; ya da fotoğrafın açıklamasına yaz.'), None
            target = row
        best = max(sizes, key=lambda p: (p.get('width') or 0) * (p.get('height') or 0))
        info = self.api(cfg['token'], 'getFile', {'file_id': best['file_id']})
        body = self.download(cfg['token'], info['file_path'])
        if body[:3] != b'\xff\xd8\xff':
            return 'Bu fotoğrafı açamadım; bir daha dener misin?', None
        pid = uuid.uuid4().hex
        os.makedirs(self.photos_dir, exist_ok=True)
        with open(os.path.join(self.photos_dir, pid + '.jpg'), 'wb') as f:
            f.write(body)
        if caption:
            reply, markup = self.on_record(chat_id, caption, photo=pid)
            return reply, markup
        target['photo'] = pid
        self.write('transactions', target['id'], target)
        return f'📎 Fotoğraf kayda eklendi\n{self.describe(target, self.load_data())}', None

    def on_button(self, q):
        chat_id = ((q.get('message') or {}).get('chat') or {}).get('id')
        cfg = self.config()
        if not any(c['id'] == chat_id for c in cfg.get('chats', [])) or self.store is None:
            return self.api(cfg['token'], 'answerCallbackQuery', {'callback_query_id': q.get('id')})
        kind, _, rest = (q.get('data') or '').partition(':')
        note = ''
        msg_id = (q.get('message') or {}).get('message_id')
        if kind == 'geri':
            row = self.store.get('transactions', rest)
            if row and int(time.time() * 1000) - (row.get('createdAt') or 0) <= UNDO_WINDOW:
                self.write('transactions', rest, None)
                note = 'Geri alındı'
                self.api(cfg['token'], 'editMessageText', {'chat_id': chat_id, 'message_id': msg_id, 'parse_mode': 'HTML',
                                                            'text': f'↩️ Geri alındı\n<s>{self.describe(row, self.load_data())}</s>'})
            else:
                note = 'Bu kayıt artık burada geri alınamıyor; uygulamadan silebilirsin.'
        elif kind == 'kim':
            person, _, rid = rest.partition(':')
            if person in ('me', 'spouse', 'shared'):
                self.set_chat(chat_id, person=person)
                row = self.store.get('transactions', rid)
                if row and row.get('person') != person:
                    row['person'] = person
                    self.write('transactions', rid, row)
                note = f'Tamam, bundan sonra {person_names(self.load_data())[person]} olarak yazarım.'
                self.api(cfg['token'], 'editMessageReplyMarkup', {'chat_id': chat_id, 'message_id': msg_id, 'reply_markup': {
                    'inline_keyboard': [[{'text': '↩️ Geri al', 'callback_data': f'geri:{rid}'}]]}})
        self.api(cfg['token'], 'answerCallbackQuery', dict({'callback_query_id': q.get('id')}, **({'text': note} if note else {})))

    def tick(self, now):
        """Saati gelmişse günün mesajını bir kez gönderir. Gönderilen sohbet sayısını döner."""
        cfg = self.config()
        today = now.date().isoformat()
        if not cfg.get('token') or not cfg.get('chats'):
            return 0
        if not cfg.get('hour', DEFAULT_HOUR) <= now.hour < LAST_HOUR or (self.retry_at and now < self.retry_at):
            return 0
        sent = self.tick_month(now, cfg)
        if cfg.get('last') == today:
            return sent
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

    def tick_month(self, now, cfg):
        """Ayın ilk üç günü içinde, geçen ayın özetini bir kez gönderir."""
        prev = add_months(month_of(now.date()), -1)
        if now.day > 3 or cfg.get('last_month') == prev:
            return 0
        text = month_message(self.load_data(), prev)
        sent = self.broadcast(text) if text else 0
        if text and not sent:
            self.retry_at = now + timedelta(minutes=10)
            return 0
        self.modify(lambda c: c.update(last_month=prev))
        if sent:
            self.log(f'Telegram: {prev} özeti {sent} sohbete gönderildi')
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
                                   {'offset': cfg.get('offset', 0), 'timeout': 25, 'allowed_updates': ['message', 'callback_query']}, timeout=35)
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
