"""Exercise the actual inline Cognito trigger, not a second implementation."""
import json
import os
from pathlib import Path
import unittest
from unittest.mock import patch

template = json.loads((Path(__file__).parent / "foundation.json").read_text())
namespace = {}
exec(template["Resources"]["TestSignupGate"]["Properties"]["Code"]["ZipFile"], namespace)


class ControlledSignup(unittest.TestCase):
    def event(self, source, email):
        return {"triggerSource": source, "request": {"userAttributes": {"email": email}}, "response": {}}

    def test_aliases_are_accepted_but_not_auto_confirmed(self):
        with patch.dict(os.environ, {"TEST_MAILBOX": "tester@gmail.com"}):
            event = self.event("PreSignUp_SignUp", "tester+cwtest-01@gmail.com")
            self.assertEqual(namespace["handler"](event, None)["response"], {})

    def test_unauthorized_email_addresses_fail_closed(self):
        with patch.dict(os.environ, {"TEST_MAILBOX": "tester@gmail.com"}):
            for email in ("tester@gmail.com", "other+cwtest-01@gmail.com",
                          "tester+cwtest-a@gmail.com.evil", "tester+cwtest-@gmail.com"):
                with self.subTest(email=email), self.assertRaises(ValueError):
                    namespace["handler"](self.event("PreSignUp_SignUp", email), None)

    def test_admin_invitations_are_unchanged(self):
        event = self.event("PreSignUp_AdminCreateUser", "other@example.invalid")
        self.assertEqual(namespace["handler"](event, None), event)

    def test_no_mailbox_or_external_provider_disallows_signup(self):
        with patch.dict(os.environ, {"TEST_MAILBOX": ""}):
            with self.assertRaises(ValueError):
                namespace["handler"](self.event("PreSignUp_SignUp", "tester+cwtest-a@gmail.com"), None)
        with patch.dict(os.environ, {"TEST_MAILBOX": "tester@gmail.com"}):
            with self.assertRaises(ValueError):
                namespace["handler"](self.event("PreSignUp_ExternalProvider", "tester+cwtest-a@gmail.com"), None)


if __name__ == "__main__":
    unittest.main()
