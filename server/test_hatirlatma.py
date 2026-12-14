import os
import shutil
import tempfile
import unittest
from datetime import date, datetime

import hatirlatma as h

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


class FakeApi:
    def __init__(self):
        self.sent = []

    def __call__(self, token, method, payload, timeout=20):
        if method == 'getMe':
            return {'id': 42, 'username': 'KumbaraEvBot'}
        if method == 'sendMessage':
            self.sent.append((payload['chat_id'], payload['text']))
            return {}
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


if __name__ == '__main__':
    unittest.main()
