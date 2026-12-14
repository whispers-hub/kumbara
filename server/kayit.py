"""Telegram'dan kayıt girme ve aylık özet.

Bota yazılan "market 250", "dün benzin 1.250,50 kredi", "+50000 maaş" gibi mesajlar kayda çevrilir.
Kategori önerisi uygulamadakiyle aynıdır (src/lib/categorize.ts): önce aynı açıklamayla girilmiş son kaydın
kategorisi, sonra bilinen mağaza/kurum adları, sonra kategori adının geçmesi; bulunamazsa "Diğer".
"""

import re
import unicodedata
import uuid
from datetime import date, timedelta

# Uygulamadaki src/lib/categorize.ts ile aynı liste.
KEYWORDS = [
    ('c-market', ['migros', 'a101', 'bim', 'sok', 'carrefour', 'carrefoursa', 'file', 'macrocenter', 'hakmar', 'onur market', 'getir', 'istegelsin', 'bakkal', 'market', 'manav', 'kasap', 'firin', 'tarim kredi', 'happy center']),
    ('c-yemek', ['yemeksepeti', 'trendyol yemek', 'getiryemek', 'restoran', 'restaurant', 'cafe', 'kafe', 'kahve', 'starbucks', 'burger', 'pizza', 'doner', 'kebap', 'lokanta', 'simit', 'pastane', 'baklava']),
    ('c-ulasim', ['shell', 'opet', 'bp', 'petrol ofisi', 'total', 'aytemiz', 'akaryakit', 'benzin', 'otopark', 'istanbulkart', 'ankarakart', 'kentkart', 'hgs', 'ogs', 'taksi', 'uber', 'bitaksi', 'thy', 'turk hava yollari', 'pegasus', 'ajet', 'obilet', 'otobus', 'marti', 'tcdd']),
    ('c-fatura', ['enerjisa', 'ck enerji', 'elektrik', 'dogalgaz', 'igdas', 'baskentgaz', 'aksa', 'iski', 'aski', 'izsu', 'su idaresi', 'turkcell', 'vodafone', 'turk telekom', 'ttnet', 'superonline', 'turknet', 'internet', 'fatura']),
    ('c-kira', ['kira', 'aidat', 'site yonetim', 'apartman yonetim']),
    ('c-giyim', ['lc waikiki', 'lcw', 'defacto', 'koton', 'zara', 'h&m', 'mavi', 'boyner', 'flo', 'mango', 'pull&bear', 'bershka', 'colins', 'ayakkabi', 'giyim']),
    ('c-ev', ['ikea', 'koctas', 'bauhaus', 'english home', 'madame coco', 'karaca', 'vivense', 'mobilya', 'arcelik', 'vestel', 'beko', 'bosch', 'teknosa', 'mediamarkt', 'vatan bilgisayar', 'hepsiburada', 'trendyol', 'amazon']),
    ('c-saglik', ['eczane', 'hastane', 'klinik', 'saglik', 'doktor', 'dis hekimi', 'optik', 'laboratuvar']),
    ('c-eglence', ['sinema', 'cinemaximum', 'biletix', 'passo', 'steam', 'playstation', 'konser', 'tiyatro']),
    ('c-bakim', ['kuafor', 'berber', 'gratis', 'watsons', 'rossmann', 'sephora', 'eve shop', 'kozmetik']),
    ('c-abonelik', ['netflix', 'spotify', 'youtube', 'disney', 'exxen', 'blutv', 'prime video', 'apple.com', 'icloud', 'google one', 'tod', 'gain', 'abonelik']),
    ('c-egitim', ['kitap', 'd&r', 'kirtasiye', 'udemy', 'kurs', 'okul', 'universite']),
    ('c-hediye', ['cicek', 'ciceksepeti', 'hediye']),
    ('i-maas', ['maas', 'ucret', 'bordro', 'salary']),
    ('i-ek', ['faiz', 'prim', 'ikramiye', 'kira geliri']),
]

# Uygulamanın ilk açılışta kurduğu kategori ve hesaplar (src/defaults.ts); sunucuda hiç yoksa bunlar kullanılır.
DEFAULT_CATEGORIES = [
    ('c-market', 'Market', 'expense'), ('c-fatura', 'Faturalar', 'expense'), ('c-kira', 'Kira ve aidat', 'expense'),
    ('c-ulasim', 'Ulaşım ve yakıt', 'expense'), ('c-yemek', 'Dışarıda yemek', 'expense'), ('c-giyim', 'Giyim', 'expense'),
    ('c-ev', 'Ev eşyası', 'expense'), ('c-saglik', 'Sağlık', 'expense'), ('c-eglence', 'Eğlence', 'expense'),
    ('c-bakim', 'Kişisel bakım', 'expense'), ('c-abonelik', 'Abonelikler', 'expense'), ('c-hediye', 'Hediye', 'expense'),
    ('c-egitim', 'Eğitim', 'expense'), ('c-diger', 'Diğer', 'expense'),
    ('i-maas', 'Maaş', 'income'), ('i-ek', 'Ek gelir', 'income'), ('i-hediye', 'Hediye ve altın', 'income'), ('i-diger', 'Diğer gelir', 'income'),
]
DEFAULT_ACCOUNTS = [('a-nakit', 'Nakit', 'cash'), ('a-banka', 'Banka kartı', 'debit'), ('a-kredi', 'Kredi kartı', 'credit')]

FOLD = str.maketrans('çğıöşüâîû', 'cgiosuaiu')
CARD_WORDS = {'kart', 'kartla', 'karttan', 'kartindan', 'kartimla', 'kartimdan', 'kk'}
GENERIC = {'kart', 'karti', 'kartim', 'hesap', 'hesabi', 'banka'}
DAY_WORDS = {'dun': 1, 'bugun': 0}
TWO_DAY_WORDS = {('evvelsi', 'gun'): 2, ('onceki', 'gun'): 2, ('evvelki', 'gun'): 2}
TYPE_WORDS = {'gelir': 'income', 'gider': 'expense', 'harcama': 'expense'}


def tr_lower(s):
    return s.replace('I', 'ı').replace('İ', 'i').lower()


def fold(s):
    return re.sub(r'\s+', ' ', unicodedata.normalize('NFC', tr_lower(s)).translate(FOLD)).strip()


def tr_capitalize(s):
    if not s:
        return s
    head = {'i': 'İ', 'ı': 'I'}.get(s[0], s[0].upper())
    return head + s[1:]


def _boundary(word):
    return re.compile(r'(^|[^a-z0-9])' + re.escape(word) + r'($|[^a-z0-9])')


KEYWORD_RE = [(cid, [_boundary(w) for w in words]) for cid, words in KEYWORDS]


# ---------------------------------------------------------------- kategori ve hesap

def categories_of(data):
    cats = data.get('categories') or []
    if not cats:
        return [{'id': i, 'name': n, 'type': t, 'order': k} for k, (i, n, t) in enumerate(DEFAULT_CATEGORIES)]
    return sorted(cats, key=lambda c: c.get('order') or 0)


def accounts_of(data):
    accs = data.get('accounts') or []
    if not accs:
        return [{'id': i, 'name': n, 'kind': k, 'order': o} for o, (i, n, k) in enumerate(DEFAULT_ACCOUNTS)]
    return sorted((a for a in accs if not a.get('hidden')), key=lambda a: a.get('order') or 0)


def learn(txs):
    out = {}
    for t in sorted(txs, key=lambda t: t.get('date') or ''):
        f = fold(t.get('note') or '')
        if f and t.get('categoryId'):
            out[f] = t['categoryId']
    return out


def suggest_category(desc, typ, categories, learned):
    usable = [c for c in categories if c.get('type') == typ and not c.get('hidden')]
    ids = {c['id'] for c in usable}
    f = fold(desc)
    prev = learned.get(f)
    if prev in ids:
        return prev
    for cid, res in KEYWORD_RE:
        if cid in ids and any(r.search(f) for r in res):
            return cid
    for c in usable:
        words = [w for w in re.split(r'[^a-z0-9]+', fold(c.get('name') or '')) if len(w) >= 4]
        if any(_boundary(w).search(f) for w in words):
            return c['id']
    other = 'i-diger' if typ == 'income' else 'c-diger'
    return other if other in ids else (usable[-1]['id'] if usable else other)


def guess_type(desc, categories, learned):
    by_id = {c['id']: c for c in categories}
    prev = by_id.get(learned.get(fold(desc)))
    if prev:
        return prev.get('type') or 'expense'
    f = fold(desc)
    for cid, res in KEYWORD_RE:
        if any(r.search(f) for r in res):
            return 'income' if cid.startswith('i-') else 'expense'
    return 'expense'


def match_account(tokens, accounts):
    """Mesajda adı geçen hesap: (hesap, kullanılan kelime sıraları). "kart", "kk" tek kredi kartını seçer."""
    best, best_score, best_used = None, 0, set()
    for a in accounts:
        words = [w for w in fold(a.get('name') or '').split() if len(w) >= 3]
        words = [w for w in words if w not in GENERIC] or words
        used = {i for i, t in enumerate(tokens) for w in words if t.startswith(w) and len(w) >= min(4, len(t))}
        score = len(used)
        if score > best_score:
            best, best_score, best_used = a, score, used
    if best:
        return best, best_used
    card = [i for i, t in enumerate(tokens) if t in CARD_WORDS or t.startswith('kredi')]
    credits = [a for a in accounts if a.get('kind') == 'credit']
    if card and credits:
        return credits[0], set(card)
    return None, set()


def default_account(accounts):
    for a in accounts:
        if a.get('kind') == 'cash':
            return a
    return accounts[0] if accounts else {'id': 'a-nakit', 'name': 'Nakit'}


# ---------------------------------------------------------------- tutar ve tarih

def parse_amount(tok):
    """'250', '1.250,50', '1250.5', '250tl', '+5000' → (kuruş, işaret) ya da None."""
    t = tok.strip().lower().replace('₺', '')
    for suffix in ('tl', 'lira'):
        if t.endswith(suffix) and t[:-len(suffix)][-1:].isdigit():
            t = t[:-len(suffix)]
    t = t.rstrip('.,')
    sign = ''
    if t[:1] in ('+', '-', '−'):
        sign, t = ('-' if t[0] in '-−' else '+'), t[1:]
    m = re.fullmatch(r'(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?', t)
    if not m:
        m = re.fullmatch(r'(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?', t)
        if not m:
            return None
        whole = m.group(1).replace(',', '')
    else:
        whole = m.group(1).replace('.', '')
    frac = (m.group(2) or '').ljust(2, '0')
    value = int(whole) * 100 + int(frac or 0)
    return (value, sign) if value > 0 else None


def parse_day(tok, today):
    m = re.fullmatch(r'(\d{1,2})[./](\d{1,2})(?:[./](\d{2}|\d{4}))?', tok)
    if not m:
        return None
    d, mo, y = int(m.group(1)), int(m.group(2)), m.group(3)
    year = today.year if not y else int(y) + (2000 if len(y) == 2 else 0)
    try:
        out = date(year, mo, d)
    except ValueError:
        return None
    if not y and out > today:
        out = date(year - 1, mo, d) if not (mo == 2 and d == 29) else out
    return out


def parse_entry(text, today, data, person=None):
    """Mesajı kayda çevirir. Tutar bulunamazsa None. Kayıt sözlüğü uygulamadaki Transaction ile aynıdır."""
    raw = text.split()
    tokens = [fold(t) for t in raw]
    used = set()
    when = today
    amount, sign = None, ''

    for i, t in enumerate(tokens):
        if t in DAY_WORDS:
            when, used = today - timedelta(days=DAY_WORDS[t]), used | {i}
        elif i + 1 < len(tokens) and (t, tokens[i + 1]) in TWO_DAY_WORDS:
            when, used = today - timedelta(days=TWO_DAY_WORDS[(t, tokens[i + 1])]), used | {i, i + 1}
    numbers = [i for i, t in enumerate(tokens) if i not in used and parse_amount(t)]
    dated = [i for i, t in enumerate(tokens) if i not in used and parse_day(t, today)
             and ('/' in t or t.count('.') == 2 or len(numbers) > 1)]
    for i in dated[:1]:
        when, used = parse_day(tokens[i], today), used | {i}
    for i in numbers:
        if i in used:
            continue
        amount, sign = parse_amount(tokens[i])
        used.add(i)
        if i + 1 < len(tokens) and tokens[i + 1] == 'bin':
            amount, used = amount * 1000, used | {i + 1}
        break
    if not amount:
        return None

    typ = None
    for i, t in enumerate(tokens):
        if t in TYPE_WORDS and i not in used:
            typ, used = TYPE_WORDS[t], used | {i}
    who = person or 'shared'
    for i, t in enumerate(tokens):
        if t == 'ortak' and i not in used:
            who, used = 'shared', used | {i}

    accounts = accounts_of(data)
    acc, acc_used = match_account([t if i not in used else '' for i, t in enumerate(tokens)], accounts)
    used |= acc_used
    acc = acc or default_account(accounts)

    categories = categories_of(data)
    learned = learn(data.get('transactions') or [])
    note = ' '.join(w for i, w in enumerate(raw) if i not in used).strip(' ,.-')
    if sign == '+':
        typ = 'income'
    elif sign == '-' and not typ:
        typ = 'expense'
    typ = typ or guess_type(note, categories, learned)
    cat = suggest_category(note, typ, categories, learned)
    if not note:
        note = next((c.get('name') for c in categories if c['id'] == cat), '')
    return {
        'id': str(uuid.uuid4()),
        'type': typ,
        'amount': amount,
        'categoryId': cat,
        'accountId': acc['id'],
        'person': who,
        'date': when.isoformat(),
        'note': tr_capitalize(note)[:80],
    }


# ---------------------------------------------------------------- aylık özet

def month_totals(data, month, occurrences):
    """(gelir, gider, {kategori: gider}); taksitler o aya düşen tutarlarıyla gidere girer (uygulamadaki gibi)."""
    income = expense = 0
    by_cat = {}
    for t in data.get('transactions') or []:
        if not str(t.get('date') or '').startswith(month):
            continue
        a = int(t.get('amount') or 0)
        if t.get('type') == 'income':
            income += a
        else:
            expense += a
            by_cat[t.get('categoryId')] = by_cat.get(t.get('categoryId'), 0) + a
    for inst in data.get('installments') or []:
        for m, _, a, _ in occurrences(inst):
            if m == month:
                expense += a
                by_cat[inst.get('categoryId')] = by_cat.get(inst.get('categoryId'), 0) + a
    return income, expense, by_cat
