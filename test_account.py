import unittest
from unittest.mock import patch, Mock
import auth, app
class AccountTests(unittest.TestCase):
 def setUp(self):
    self.user=dict(id='12345678123456781234567812345678',email='example@example.org',email_confirmed_at='yes')
    self.body=dict(current='previousExample',password='newExample')
 @patch('auth.provider')
 def test_name(self,p):
    result,_=auth.update_account('name',{'name':' Айша '},self.user,'token')
    self.assertEqual(auth.profile(dict(self.user,user_metadata=p.call_args.args[1]['data']))['name'],result['name'])
    with self.assertRaises(auth.AuthError):auth.update_account('name',{'name':'   '},self.user,'token')
 @patch('auth.provider')
 def test_wrong_password(self,p):
    p.side_effect=auth.AuthError(400,'credentials')
    with self.assertRaises(auth.AuthError):auth.update_account('password',self.body,self.user,'token')
    self.assertEqual(p.call_count,1)
 @patch('auth.provider')
 def test_password(self,p):
    p.return_value=dict(user=self.user,access_token='fresh')
    _,headers=auth.update_account('password',self.body,self.user,'token')
    self.assertEqual(p.call_args.kwargs['token'],'fresh')
    self.assertIn('Max-Age=0',headers[0][1])
 @patch('auth.provider')
 def test_wrong_owner(self,p):
    p.return_value=dict(user={'id':'other'},access_token='fresh')
    with self.assertRaises(auth.AuthError):auth.update_account('password',self.body,self.user,'token')
    self.assertEqual(p.call_count,1)
 def test_cover(self):
    store=Mock()
    app.study_request('/api/cover','POST',{'photo':'ocean'},store)
    store.avatar.assert_called_with('ocean',cover=True)
    with self.assertRaises(ValueError):app.study_request('/api/cover','POST',{'photo':'https://invalid'},store)
