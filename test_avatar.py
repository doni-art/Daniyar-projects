import app, unittest, uuid, json
from unittest.mock import patch
from urllib.error import HTTPError
from io import BytesIO

class AvatarTests(unittest.TestCase):
 def test_round_trip(self):
    store=app.StudentStore(str(uuid.uuid4()),'test')
    with patch('database.auth.URL','https://test.invalid'),patch('database.urlopen') as send:
        response=send.return_value.__enter__.return_value
        response.read.return_value=b'{}'
        photo='data:image/jpeg;base64,/9j/2Q=='
        for value in [photo,'']:
            app.study_request('/api/avatar','POST',{'photo':value},store)
            req=send.call_args.args[0]
            self.assertIn('/'+store.owner+'/profile/avatar.json',req.full_url)
            self.assertEqual(req.get_header('X-upsert'),'true')
            response.read.return_value=req.data
            self.assertEqual(app.study_request('/api/avatar','GET',{},store),{'photo':value})
        send.side_effect=HTTPError('',400,'',{},BytesIO(b'{"statusCode":"404"}'))
        self.assertEqual(store.avatar(),{'photo':''})
 def test_invalid(self):
    for value in ['https://example.org','data:image/jpeg;base64,QUJD',None,'a'*250000]:
        with self.assertRaises(ValueError):
            app.study_request('/api/avatar','POST',{'photo':value},None)
