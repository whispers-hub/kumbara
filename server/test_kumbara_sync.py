import json
import os
import shutil
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

import kumbara_sync as ks


class SyncServerTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.store = ks.Store(os.path.join(self.dir, 'k.db'))
        self.photos = os.path.join(self.dir, 'photos')
        self.httpd = ThreadingHTTPServer(('127.0.0.1', 0), ks.make_handler(self.store, 'gizli-kod-1234567890', photos_dir=self.photos))
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        self.base = f'http://127.0.0.1:{self.httpd.server_address[1]}'

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        self.store.db.close()
        shutil.rmtree(self.dir, ignore_errors=True)

    def call(self, method, path, body=None, token='gizli-kod-1234567890', origin=None):
        req = urllib.request.Request(self.base + path, method=method, data=None if body is None else json.dumps(body).encode())
        if token:
            req.add_header('Authorization', f'Bearer {token}')
        if body is not None:
            req.add_header('Content-Type', 'application/json')
        if origin:
            req.add_header('Origin', origin)
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, json.loads(r.read() or b'null'), r.headers
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read() or b'null'), e.headers

    def test_wrong_code_is_refused(self):
        code, body, _ = self.call('GET', '/api/changes?since=0', token='yanlis')
        self.assertEqual(code, 401)
        self.assertEqual(self.call('GET', '/api/status', token=None)[1]['app'], 'kumbara-sync')

    def test_phone_gets_what_the_other_sent_and_newer_wins(self):
        tx = {'id': 't1', 'amount': 500, '_u': 100}
        code, res, _ = self.call('POST', '/api/changes', {'changes': [{'t': 'transactions', 'id': 't1', 'u': 100, 'd': tx}]})
        self.assertEqual((code, res['rejected']), (200, []))

        _, pulled, _ = self.call('GET', '/api/changes?since=0')
        self.assertEqual(pulled['changes'], [{'t': 'transactions', 'id': 't1', 'd': tx, 'u': 100}])

        # Eski bir düzenleme sunucudakini ezmez; sunucudaki hâli geri döner.
        _, res, _ = self.call('POST', '/api/changes', {'changes': [{'t': 'transactions', 'id': 't1', 'u': 50, 'd': {'id': 't1', 'amount': 1}}]})
        self.assertEqual(res['rejected'][0]['d']['amount'], 500)

        # Silme de bir değişikliktir ve diğer telefona gider.
        self.call('POST', '/api/changes', {'changes': [{'t': 'transactions', 'id': 't1', 'u': 200, 'd': None}]})
        _, pulled2, _ = self.call('GET', f'/api/changes?since={pulled["seq"]}')
        self.assertEqual(pulled2['changes'][0]['d'], None)
        self.assertEqual(self.call('GET', '/api/info')[1]['records'], 0)

    def test_bad_input_and_cors(self):
        code, _, _ = self.call('POST', '/api/changes', {'changes': [{'t': 'sync', 'id': 'x', 'u': 1, 'd': {}}]})
        self.assertEqual(code, 400)
        _, _, headers = self.call('GET', '/api/status', token=None, origin='https://whispers-hub.github.io')
        self.assertEqual(headers['Access-Control-Allow-Origin'], 'https://whispers-hub.github.io')
        _, _, headers = self.call('GET', '/api/status', token=None, origin='https://kotu.example')
        self.assertIsNone(headers['Access-Control-Allow-Origin'])


    def raw(self, method, path, data=None, token='gizli-kod-1234567890'):
        req = urllib.request.Request(self.base + path, method=method, data=data)
        req.add_header('Authorization', f'Bearer {token}')
        if data is not None:
            req.add_header('Content-Type', 'image/jpeg')
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            return e.code, e.read()

    def test_receipt_photo_is_stored_for_the_other_phone_and_pruned_after_delete(self):
        jpeg = b'\xff\xd8\xff\xe0' + b'x' * 1000
        self.assertEqual(self.raw('PUT', '/api/photos/foto-1', jpeg)[0], 200)
        self.assertEqual(self.raw('GET', '/api/photos/foto-1'), (200, jpeg))
        self.assertEqual(self.raw('GET', '/api/photos/foto-1', token='yanlis')[0], 401)
        self.assertEqual(self.raw('GET', '/api/photos/yok')[0], 404)
        self.assertEqual(self.raw('PUT', '/api/photos/foto-2', b'<html>')[0], 400)
        self.assertEqual(self.raw('PUT', '/api/photos/..%2Fkumbara', jpeg)[0], 400)

        # Kayıt fotoğrafı kullanırken silinmez; kayıt silinince bir gün sonra temizlenir.
        tx = {'id': 't1', 'photo': 'foto-1'}
        self.call('POST', '/api/changes', {'changes': [{'t': 'transactions', 'id': 't1', 'u': 1, 'd': tx}]})
        later = __import__('time').time() + 2 * ks.PHOTO_KEEP
        self.assertEqual(ks.prune_photos(self.store, self.photos, now=later), 0)
        self.call('POST', '/api/changes', {'changes': [{'t': 'transactions', 'id': 't1', 'u': 2, 'd': None}]})
        self.assertEqual(ks.prune_photos(self.store, self.photos), 0)
        self.assertEqual(ks.prune_photos(self.store, self.photos, now=later), 1)
        self.assertEqual(self.raw('GET', '/api/photos/foto-1')[0], 404)

    def test_telegram_status_when_bot_is_not_set_up(self):
        self.assertEqual(self.call('GET', '/api/telegram')[1], {'configured': False})
        self.assertEqual(self.call('GET', '/api/telegram', token='yanlis')[0], 401)


if __name__ == '__main__':
    unittest.main()
