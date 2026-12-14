import os
import shutil
import tempfile
import unittest
from datetime import date, datetime

import hatirlatma as h
import kayit
from kumbara_sync import Store

TODAY = date(2026, 12, 14)  # Pazartesi
CREATED = int(datetime(2026, 1, 1, tzinfo=h.TR).timestamp() * 1000)


def data(**o):
    d = {'recurring': [], 'transactions': [], 'installments': [], 'accounts': [], 'debts': [], 'settings': {}}
    d.update(o)
    return d


def rec(id, title, day, amount, **o):
    return dict({'id': id, 'title': title, 'type': 'expense', 'amount': amount, 'day': day, 'active': True, 'createdAt': CREATED}, **o)


class RemindersTest(unittest.TestCase):
    def test_daily_message_has_today_tomorrow_three_days_and_late_items(self):
        d = data(
            recurring=[
                rec('kira', 'Kira', 14, 1_500_000),
                rec('net', 'İnternet', 15, 45_000),
                rec('su', 'Su', 16, 20_000),  # 2 gün sonra: günlük mesaja girmez
                rec('elk', 'Elektrik', 11, 90_000),  # 3 gün gecikti
                rec('maas', 'Maaş', 14, 5_000_000, type='income'),
                rec('kasko', 'Kasko', 17, 1_200_000, every=12, anchor='2026-12'),
                rec('mtv', 'MTV', 17, 300_000, every=12, anchor='2027-01'),  # bu yıl değil
            ],
            transactions=[{'id': 't', 'type': 'expense', 'amount': 1_500_000, 'date': '2026-12-01', 'accountId': 'nakit',
                           'recurringId': 'kira', 'recurringMonth': '2026-11'}],
        )
        picked = h.pick(h.collect(d, TODAY), TODAY)
        self.assertEqual([(p['title'], p['days']) for p in picked],
                         [('Elektrik', -3), ('Kira', 0), ('İnternet', 1), ('Kasko', 3)])
        msg = h.format_message(picked, TODAY)
        self.assertIn('14 Aralık Pazartesi', msg)
        self.assertIn('<b>Bugün</b>\n• Kira — <b>15.000 ₺</b>', msg)
        self.assertIn('<b>Yarın</b>\n• İnternet — <b>450 ₺</b>', msg)
        self.assertIn('17 Aralık Perşembe (3 gün sonra)', msg)
        self.assertIn('Elektrik — <b>900 ₺</b> · 11 Ara, 3 gün geçti', msg)

    def test_paid_items_and_card_installments_are_skipped(self):
        d = data(
            recurring=[rec('kira', 'Kira', 14, 1_500_000)],
            transactions=[{'id': 't', 'type': 'expense', 'amount': 1_500_000, 'date': '2026-12-13', 'accountId': 'n',
                           'recurringId': 'kira', 'recurringMonth': '2026-12'}],
            accounts=[{'id': 'kart', 'name': 'Bonus', 'kind': 'credit'}, {'id': 'n', 'name': 'Nakit', 'kind': 'cash'}],
            installments=[
                {'id': 'a', 'title': 'Buzdolabı', 'total': 1_200_000, 'count': 12, 'date': '2026-11-15', 'startMonth': '2026-11', 'accountId': 'kart'},
                {'id': 'b', 'title': 'Koltuk', 'total': 600_000, 'count': 6, 'date': '2026-11-15', 'startMonth': '2026-11', 'accountId': 'n'},
                {'id': 'c', 'title': 'Halı', 'total': 600_000, 'count': 6, 'date': '2026-11-14', 'startMonth': '2026-11', 'accountId': 'n',
                 'paidMonths': ['2026-12']},
            ],
        )
        picked = h.pick(h.collect(d, TODAY), TODAY)
        self.assertEqual([(p['title'], p['amount']) for p in picked], [('Koltuk (taksit 2/6)', 100_000)])

    def test_unpaid_card_statement_and_debt_with_due_date(self):
        card = {'id': 'k', 'name': 'Bonus', 'kind': 'credit', 'cutoffDay': 25, 'dueDay': 15}
        d = data(
            accounts=[card],
            transactions=[
                {'id': '1', 'type': 'expense', 'amount': 300_000, 'date': '2026-11-10', 'accountId': 'k'},
                {'id': '2', 'type': 'income', 'amount': 50_000, 'date': '2026-11-20', 'accountId': 'k'},
                {'id': '3', 'type': 'expense', 'amount': 99_900, 'date': '2026-11-26', 'accountId': 'k'},  # sonraki dönem
            ],
            installments=[{'id': 'i', 'title': 'TV', 'total': 400_000, 'count': 4, 'date': '2026-11-01', 'startMonth': '2026-11', 'accountId': 'k'}],
            debts=[{'id': 'd', 'kind': 'borrowed', 'who': 'Ali', 'amount': 500_000, 'date': '2026-10-01', 'due': '2026-12-17',
                    'payments': [{'id': 'p', 'amount': 200_000, 'date': '2026-11-01'}]}],
        )
        picked = h.pick(h.collect(d, TODAY), TODAY)
        # Kasım ekstresi (26 Eki–25 Kas): 3.000 − 500 + 1.000 (TV taksiti) = 3.500 ₺, son ödeme 15 Ara
        self.assertEqual([(p['title'], p['amount'], p['days']) for p in picked],
                         [('Bonus ekstresi', 350_000, 1), ('Borç ödemesi · Ali', 300_000, 3)])
        d['settings']['stmt:k:2026-11-25'] = 1765000000000
        self.assertEqual([p['title'] for p in h.pick(h.collect(d, TODAY), TODAY)], ['Borç ödemesi · Ali'])

    def test_warranty_end_is_reminded_30_and_7_days_before_and_on_the_day(self):
        d = data(warranties=[{'id': 'w1', 'title': 'Buzdolabı', 'date': '2024-01-13', 'until': '2027-01-13'},
                             {'id': 'w2', 'title': 'Telefon', 'date': '2025-12-21', 'until': '2026-12-21'},
                             {'id': 'w3', 'title': 'Ütü', 'date': '2024-12-15', 'until': '2026-12-15'}])
        picked = h.pick(h.collect(d, TODAY), TODAY)
        self.assertEqual([(p['title'], p['days']) for p in picked], [('Telefon garantisi', 7), ('Buzdolabı garantisi', 30)])
        self.assertNotIn('Ödediysen', h.format_message(picked, TODAY))

    def test_month_summary_counts_installments_and_compares_with_previous_month(self):
        d = data(
            transactions=[{'id': 'a', 'type': 'income', 'amount': 5_000_000, 'date': '2026-11-01', 'categoryId': 'i-maas'},
                          {'id': 'b', 'type': 'expense', 'amount': 1_500_000, 'date': '2026-11-03', 'categoryId': 'c-kira'},
                          {'id': 'c', 'type': 'expense', 'amount': 400_000, 'date': '2026-11-20', 'categoryId': 'c-market'},
                          {'id': 'd', 'type': 'expense', 'amount': 1_000_000, 'date': '2026-10-05', 'categoryId': 'c-kira'}],
            installments=[{'id': 'i', 'title': 'TV', 'total': 1_200_000, 'count': 12, 'startMonth': '2026-06', 'date': '2026-06-10',
                           'categoryId': 'c-ev', 'accountId': 'k'}],
        )
        text = h.month_message(d, '2026-11')
        self.assertIn('Kasım 2026 özeti', text)
        self.assertIn('Gelir: <b>50.000 ₺</b>', text)
        self.assertIn('Gider: <b>20.000 ₺</b> (Ekim\'a göre %82 fazla)', text)
        self.assertIn('Kalan: <b>30.000 ₺</b>', text)
        self.assertIn('• Kira ve aidat — 15.000 ₺\n• Market — 4.000 ₺\n• Ev eşyası — 1.000 ₺', text)
        self.assertIsNone(h.month_message(d, '2026-04'))


class EntryTest(unittest.TestCase):
    def test_messages_become_records(self):
        d = data(transactions=[{'note': 'Kasap Ali', 'categoryId': 'c-market', 'date': '2026-12-01'}])
        got = lambda t: {k: v for k, v in kayit.parse_entry(t, TODAY, d, 'me').items() if k != 'id'}
        self.assertEqual(got('market 250'), {'type': 'expense', 'amount': 25_000, 'categoryId': 'c-market', 'accountId': 'a-nakit',
                                             'person': 'me', 'date': '2026-12-14', 'note': 'Market'})
        self.assertEqual(got('dün benzin 1.250,50 kredi'),
                         {'type': 'expense', 'amount': 125_050, 'categoryId': 'c-ulasim', 'accountId': 'a-kredi', 'person': 'me',
                          'date': '2026-12-13', 'note': 'Benzin'})
        self.assertEqual(got('+50000 maaş')['type'], 'income')
        self.assertEqual(got('+50000 maaş')['categoryId'], 'i-maas')
        self.assertEqual(got('12.12 eczane 85,90 ortak')['date'], '2026-12-12')
        self.assertEqual(got('12.12 eczane 85,90 ortak')['person'], 'shared')
        self.assertEqual(got('kira 15 bin')['amount'], 1_500_000)
        self.assertEqual(got('kasap ali 400')['categoryId'], 'c-market')
        self.assertIsNone(kayit.parse_entry('merhaba', TODAY, d))


class FakeApi:
    def __init__(self):
        self.sent = []
        self.calls = []

    def __call__(self, token, method, payload, timeout=20):
        self.calls.append((method, payload))
        if method == 'getMe':
            return {'id': 42, 'username': 'KumbaraEvBot'}
        if method == 'sendMessage':
            self.sent.append((payload['chat_id'], payload['text']))
            return {}
        if method == 'getFile':
            return {'file_path': 'photos/file_1.jpg'}
        return True


class BotTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.api = FakeApi()
        self.data = data(recurring=[rec('kira', 'Kira', 14, 1_500_000)])
        self.tg = h.Telegram(self.dir, lambda: self.data, 'erisim-kodu-123456', log=lambda m: None, api=self.api)
        self.tg.setup('123:abc')

    def tearDown(self):
        shutil.rmtree(self.dir, ignore_errors=True)

    def msg(self, chat_id, text, name='Melike'):
        return {'update_id': 1, 'message': {'chat': {'id': chat_id, 'first_name': name}, 'text': text}}

    def test_spouses_join_with_the_pair_code_only(self):
        self.tg.handle(self.msg(1, '/start yanlis-kod'))
        self.assertEqual(self.tg.status()['chats'], [])
        self.assertIn('Telegram\'a katıl', self.api.sent[-1][1])

        link = self.tg.status()['link']
        self.assertTrue(link.startswith('https://t.me/KumbaraEvBot?start='))
        code = link.split('start=')[1]
        self.tg.handle(self.msg(1, f'/start {code}'))
        self.tg.handle(self.msg(2, f'/start {code}', name='Eşi'))
        self.assertEqual([c['name'] for c in self.tg.status()['chats']], ['Melike', 'Eşi'])

        self.tg.handle(self.msg(2, '/durdur'))
        self.assertEqual([c['id'] for c in self.tg.status()['chats']], [1])
        self.assertTrue(os.path.exists(os.path.join(self.dir, 'telegram.json')))

    def test_daily_message_goes_once_after_the_hour(self):
        self.tg.handle(self.msg(1, f'/start {self.tg.pair_code()}'))
        self.api.sent.clear()
        self.assertEqual(self.tg.tick(datetime(2026, 12, 14, 8, 59, tzinfo=h.TR)), 0)
        self.assertEqual(self.tg.tick(datetime(2026, 12, 14, 9, 0, tzinfo=h.TR)), 1)
        self.assertEqual(self.tg.tick(datetime(2026, 12, 14, 12, 0, tzinfo=h.TR)), 0)
        self.assertEqual(len(self.api.sent), 1)
        self.assertIn('Kira', self.api.sent[0][1])

        self.tg.update({'hour': 20})
        self.assertEqual(self.tg.tick(datetime(2026, 12, 15, 19, 0, tzinfo=h.TR)), 0)
        with self.assertRaises(ValueError):
            self.tg.update({'hour': 3})

    def test_last_months_summary_goes_once_at_the_start_of_the_month(self):
        self.data['transactions'] = [{'id': 'm', 'type': 'expense', 'amount': 40_000, 'date': '2026-12-05', 'categoryId': 'c-market'}]
        self.tg.handle(self.msg(1, f'/start {self.tg.pair_code()}'))
        self.api.sent.clear()
        self.tg.tick(datetime(2027, 1, 1, 9, 0, tzinfo=h.TR))
        self.tg.tick(datetime(2027, 1, 2, 9, 0, tzinfo=h.TR))
        summaries = [t for _, t in self.api.sent if 'Aralık 2026 özeti' in t]
        self.assertEqual(len(summaries), 1)


class RecordBotTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.api = FakeApi()
        self.store = Store(os.path.join(self.dir, 'kumbara.db'))
        self.photos = os.path.join(self.dir, 'photos')
        self.tg = h.Telegram(self.dir, lambda: self.store.load_tables(h.TABLES), 'erisim-kodu-123456', log=lambda m: None,
                             api=self.api, store=self.store, photos_dir=self.photos,
                             download=lambda token, path: b'\xff\xd8\xff\xe0fis')
        self.tg.clock = lambda: datetime(2026, 12, 14, 12, 0, tzinfo=h.TR)
        self.tg.setup('123:abc')
        self.tg.handle({'message': {'chat': {'id': 1, 'first_name': 'A'}, 'text': f'/start {self.tg.pair_code()}'}})

    def tearDown(self):
        self.store.db.close()
        shutil.rmtree(self.dir, ignore_errors=True)

    def records(self):
        return self.store.load_tables(['transactions'])['transactions']

    def button(self, data):
        self.tg.handle({'callback_query': {'id': 'q', 'data': data, 'message': {'message_id': 9, 'chat': {'id': 1}}}})

    def test_chat_message_is_saved_and_can_be_undone(self):
        self.tg.handle({'message': {'chat': {'id': 2}, 'text': 'market 250'}})  # katılmamış sohbet yazamaz
        self.assertEqual(self.records(), [])

        self.tg.handle({'message': {'chat': {'id': 1}, 'text': 'migros 250'}})
        [tx] = self.records()
        self.assertEqual((tx['amount'], tx['categoryId'], tx['person'], tx['note']), (25_000, 'c-market', 'shared', 'Migros'))
        self.assertIn('Gider kaydedildi', self.api.sent[-1][1])

        self.button(f'kim:me:{tx["id"]}')
        self.assertEqual(self.records()[0]['person'], 'me')
        self.tg.handle({'message': {'chat': {'id': 1}, 'text': 'benzin 1500'}})
        self.assertEqual(sorted(t['person'] for t in self.records()), ['me', 'me'])
        self.assertNotIn('kimin harcaması', self.api.sent[-1][1])

        self.button(f'geri:{tx["id"]}')
        self.assertEqual([t['note'] for t in self.records()], ['Benzin'])

        self.tg.handle({'message': {'chat': {'id': 1}, 'text': 'merhaba'}})
        self.assertIn('Tutarı bulamadım', self.api.sent[-1][1])

    def test_receipt_photo_goes_to_the_last_record_or_its_caption(self):
        photo = [{'file_id': 'f', 'file_size': 90_000, 'width': 1280, 'height': 960}]
        self.tg.handle({'message': {'chat': {'id': 1}, 'photo': photo}})
        self.assertIn('hangi kayda', self.api.sent[-1][1])

        self.tg.handle({'message': {'chat': {'id': 1}, 'text': 'eczane 85'}})
        self.tg.handle({'message': {'chat': {'id': 1}, 'photo': photo}})
        [tx] = self.records()
        self.assertTrue(os.path.exists(os.path.join(self.photos, tx['photo'] + '.jpg')))
        self.assertIn(tx['photo'], self.store.photo_refs())

        self.tg.handle({'message': {'chat': {'id': 1}, 'photo': photo, 'caption': 'a101 120'}})
        withcap = [t for t in self.records() if t['note'] == 'A101']
        self.assertEqual(len(withcap), 1)
        self.assertTrue(withcap[0].get('photo'))


if __name__ == '__main__':
    unittest.main()
