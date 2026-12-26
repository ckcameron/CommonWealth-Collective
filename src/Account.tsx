import { Fragment, useState, type FormEvent } from 'react'
import { ArrowUpRight, LogOut } from 'lucide-react'
import { confirmEmail, createPool, register, resendCode, signIn, type Challenge, type Login } from './lib/auth'

const isolatedTest = import.meta.env.VITE_DEPLOYMENT_ENVIRONMENT === 'test'
export const signupAvailable = !isolatedTest || import.meta.env.VITE_TEST_SIGNUP_ENABLED === 'true'
const pool = createPool(import.meta.env.VITE_COGNITO_USER_POOL_ID, import.meta.env.VITE_COGNITO_CLIENT_ID)

type Step = 'signin' | 'signup' | 'confirm' | Challenge

function SignIn({ onLogin, startSignup }: { onLogin: (login: Login) => void; startSignup: boolean }) {
  const [step, setStep] = useState<Step>(startSignup && signupAvailable ? 'signup' : 'signin')
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const challenge = typeof step === 'object' ? step : null
  const title = step === 'signin' ? 'SIGN IN' : step === 'signup' ? 'CREATE ACCOUNT'
    : step === 'confirm' ? 'CONFIRM EMAIL' : challenge?.setupKey ? 'SET UP MFA' : 'VERIFY SIGN-IN'

  function show(next: Step, notice = '') {
    setStep(next)
    setMessage(notice)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !pool || (!signupAvailable && step === 'signup')) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const password = String(fields.get('password') ?? '')
    const code = String(fields.get('code') ?? '')
    const username = email.trim()
    const resend = (event.nativeEvent as SubmitEvent).submitter?.id === 'resend'
    setBusy(true)
    setMessage('')
    try {
      if (step === 'signup') {
        if (fields.get('agree')!=='yes') { setMessage('Accept all three documents before creating your account.'); return }
        const confirmed = await register(pool, username, password, String(fields.get('name')).trim())
        if (confirmed) show('signin', 'Account created. Sign in to set up your authenticator.')
        else show('confirm', 'Check your email for a confirmation code.')
      } else if (step === 'confirm') {
        if (resend) {
          await resendCode(pool, username)
          setMessage('Check your email for a new code.')
        } else {
          await confirmEmail(pool, username, code)
          show('signin', 'Email confirmed. Sign in to set up your authenticator.')
        }
      } else if (step === 'signin') {
        show(await signIn(pool, username, password))
      } else {
        const login = await step.verify(code)
        // A late response after leaving the account page must not sign anyone in.
        if (form.isConnected) onLogin(login)
        else login.signOut()
      }
    } catch (error) {
      const reason = error instanceof Error ? error.name : ''
      if (reason === 'UserNotConfirmedException') show('confirm', 'Confirm your email to finish signing up.')
      else if (reason === 'LimitExceededException' || reason === 'TooManyRequestsException') setMessage('Too many attempts. Please wait before trying again.')
      else if (challenge && reason === 'NotAuthorizedException') show('signin', 'The challenge expired. Sign in again.')
      else if (resend) setMessage('Could not send a new code. Please wait and try again.')
      else if (challenge || step === 'confirm') setMessage('Could not verify the code. Check the code and try again.')
      else if (step === 'signup') setMessage(isolatedTest ? 'Could not create your test account. Check your email and password requirements, or try signing in.' : 'Could not create your account. Check the password requirements or try signing in.')
      else setMessage('Could not sign in. Check your email and password and try again.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="account-panel">
    <h2>{title}.</h2>
    {step === 'signup' && <p>Use 14+ characters, including upper and lowercase letters, a number and symbol. You’ll need an authenticator app. Names are self-reported; no ID documents required.</p>}
    {step === 'confirm' && <p>Enter the code sent to {email}.</p>}
    {challenge?.setupKey && <>
      <p>In your authenticator app, add a time-based account for CommonWealth Collective using this private setup key. Keep the key secret.</p>
      <p><code>{challenge.setupKey.match(/.{1,8}/g)?.map((part, index) => <Fragment key={index}>{part}<wbr/></Fragment>)}</code></p>
    </>}
    {challenge && <p>Enter the current six-digit code from your authenticator app.</p>}
    <form key={title} className="account-form" onSubmit={submit}>
      {step === 'signup' && <label>DISPLAY NAME<input name="name" required pattern=".*\S.*" maxLength={120} autoComplete="name" disabled={busy}/></label>}
      {step === 'signin' || step === 'signup' ? <>
        <label>EMAIL<input type="email" required autoComplete="username" maxLength={254} disabled={busy} value={email} onChange={e => setEmail(e.target.value)}/></label>
        <label>PASSWORD<input name="password" type="password" required minLength={step === 'signup' ? 14 : undefined} maxLength={256} disabled={busy} autoComplete={step === 'signup' ? 'new-password' : 'current-password'}/></label>
      </> : <label>{challenge ? 'AUTHENTICATOR CODE' : 'EMAIL CODE'}<input name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} disabled={busy}/></label>}
      {step === 'signup' && <AgreementCheckbox disabled={busy}/>}
      <button type="submit" className="account-submit" disabled={busy}>{busy ? 'PLEASE WAIT…' : challenge ? 'VERIFY' : title} <ArrowUpRight size={16}/></button>
      {step === 'confirm' && <button type="submit" className="account-switch" disabled={busy} id="resend" formNoValidate>Send a new code</button>}
    </form>
    {(signupAvailable || step !== 'signin') && <button className="account-switch" disabled={busy} onClick={() => show(step === 'signin' ? 'signup' : 'signin')}>
      {step === 'signin' ? (isolatedTest ? 'Create a test volunteer account' : 'Need an account? Create one.') : 'Back to sign in'}
    </button>}
    {isolatedTest && <p>{signupAvailable ? 'Test volunteers: use an email address you can access and a fictional display name. Email confirmation and authenticator MFA are required.' : 'Test access is invitation-only.'} Do not enter real volunteer information.</p>}
    {message && <p className="account-message" role="status">{message}</p>}
  </section>
}

export function AgreementCheckbox({disabled=false}:{disabled?:boolean}) {
  return <div className="agreement-checkbox">
    <p>Review the <a href="/terms-and-privacy#terms" target="_blank" rel="noopener noreferrer">Terms of Use</a>, <a href="/terms-and-privacy#privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>, and <a href="/terms-and-privacy#agreement" target="_blank" rel="noopener noreferrer">Site Login / User Agreement</a>, and <a href="/policies-and-forms" target="_blank" rel="noopener noreferrer">Safety policies and forms</a>.</p>
    <label><input name="agree" value="yes" type="checkbox" required disabled={disabled}/> I have read and agree to these policies, including the use of my self-reported name, and acknowledge the volunteer safety and task boundaries. I understand that driving, partner placements and events require separate authorization, and that media consent is optional and separate. I understand that accepting this agreement does not authorize sharing my private information. I affirm that I am at least 18 years of age and reside in the greater Los Angeles area or elsewhere in Southern California.</label>
  </div>
}

export function Account({ login, onChange, startSignup = false }: { login: Login | null; onChange: (next: Login | null) => void; startSignup?: boolean }) {
  if (!pool) return <section className="account-panel"><h2>ACCOUNT SERVICES NOT CONFIGURED.</h2><p>Sign-in is unavailable on this site. No account data is being collected by this page.</p></section>
  if (!login) return <SignIn onLogin={onChange} startSignup={startSignup}/>
  return <section className="account-panel">
    <h2>ACCOUNT INFORMATION.</h2>
    <p><strong>Private sign-in email:</strong> {login.session.email}</p>
    <p><strong>Session:</strong> Signed in with authenticator MFA. Refreshing or closing this page ends your session.</p>
    <p>Your self-reported identity is used to manage your account; signing in does not grant membership. Account email and session information are not included in your forum profile.</p>
    <p><a href="/profile" className="account-switch">View or edit your volunteer and skill exchange profile <ArrowUpRight size={15}/></a></p>
    <button className="account-switch" onClick={() => { onChange(null); login.signOut() }}><LogOut size={15}/> SIGN OUT</button>
  </section>
}
