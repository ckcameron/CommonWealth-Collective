import { CognitoUserPool, CognitoUser, AuthenticationDetails }
from 'amazon-cognito-identity-js';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { stdin, stdout } from 'node:process';

let hidden = false;
const output = new Writable({
write(chunk, encoding, callback) {
if (!hidden) stdout.write(chunk, encoding);
callback();
}
});
const rl = createInterface({ input: stdin, output,
terminal: true, historySize: 0 });
async function ask(prompt, secret = false) {
if (!secret) return rl.question(prompt);
stdout.write(prompt);
hidden = true;
try { return await rl.question(''); }
finally { hidden = false; stdout.write('\n'); }
}
const memory = { getItem: () => null, setItem() {},
removeItem() {}, clear() {} };
const email = 'chasekierancameron@gmail.com';
const pool = new CognitoUserPool({
UserPoolId: 'us-west-2_ERaxLPyha',
ClientId: '6l6k5iajku5mc0namgp4t89ji4',
Storage: memory
});
const user = new CognitoUser({ Username: email,
Pool: pool, Storage: memory });
try {
const password = await ask('Temporary or current password: ', true);
await new Promise((resolve, reject) => {
const callbacks = {
onSuccess: resolve, onFailure: reject,
newPasswordRequired: async (_, required) => {
try {
const next = await ask('New password (14+ characters): ', true);
if (next !== await ask('Confirm new password: ', true))
throw new Error('Passwords do not match');
const attributes = {};
for (const field of required)
attributes[field] = await ask(`${field}: `);
user.completeNewPasswordChallenge(next, attributes, callbacks);
} catch (e) { reject(e); }
},
mfaSetup: () => user.associateSoftwareToken({
onFailure: reject,
associateSecretCode: async key => {
try {
console.log('Add this TOTP key to your authenticator locally:', key);
const code = await ask('Authenticator code: ', true);
user.verifySoftwareToken(code, 'CommonWealth Collective', callbacks);
} catch (e) { reject(e); }
}
}),
totpRequired: async () => {
try {
user.sendMFACode(await ask('Authenticator code: ', true),
callbacks, 'SOFTWARE_TOKEN_MFA');
} catch (e) { reject(e); }
}
};
user.authenticateUser(new AuthenticationDetails({
Username: email, Password: password
}), callbacks);
});
const attrs = await new Promise((resolve, reject) =>
user.getUserAttributes((err, values) => err ? reject(err) : resolve(values)));
if (!attrs.some(a => a.getName() === 'email_verified' && a.getValue() === 'true')) {
await new Promise((resolve, reject) =>
user.getAttributeVerificationCode('email', {
onSuccess: resolve, inputVerificationCode: resolve, onFailure: reject
}));
const code = await ask('Email verification code: ', true);
await new Promise((resolve, reject) => user.verifyAttribute('email', code, {
onSuccess: resolve, onFailure: reject
}));
}
user.signOut();
console.log('Enrollment complete. Sign in to the private portal.');
} catch (error) {
console.error('Enrollment did not complete:', error.message);
process.exitCode = 1;
} finally { rl.close(); }
