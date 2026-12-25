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

    def test_signup_modes_are_explicit_and_safe_by_default(self):
        self.assertEqual(template["Parameters"]["OpenTestSignup"]["Default"], "false")
        self.assertEqual(template["Parameters"]["TestSignupMailbox"]["Default"], "")
        self.assertEqual(template["Conditions"]["OpenTestSignupEnabled"],
                         {"Fn::Equals": [{"Ref": "OpenTestSignup"}, "true"]})
        controlled = template["Conditions"]["ControlledTestSignup"]
        self.assertIn({"Fn::Not": [{"Condition": "OpenTestSignupEnabled"}]}, controlled["Fn::And"])
        pool = template["Resources"]["Pool"]["Properties"]
        self.assertEqual(pool["AdminCreateUserConfig"]["AllowAdminCreateUserOnly"],
                         {"Fn::If": ["OpenTestSignupEnabled", False, {"Fn::If": ["ControlledTestSignup", False, True]}]})
        self.assertEqual(pool["LambdaConfig"]["Fn::If"][0], "ControlledTestSignup")
        self.assertEqual(pool["LambdaConfig"]["Fn::If"][2], {"Ref": "AWS::NoValue"})
        self.assertEqual(pool["AutoVerifiedAttributes"], ["email"])
        self.assertEqual(pool["MfaConfiguration"], "ON")
        self.assertEqual(pool["EnabledMfas"], ["SOFTWARE_TOKEN_MFA"])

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
