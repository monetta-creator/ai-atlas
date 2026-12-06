'use client';

import { useActionState } from 'react';
import {
  changePasswordAction, regenerateRecoveryCodesAction, signOutOtherSessionsAction, type FormResult,
} from '@/lib/actions/signin';
import PasswordInput from './PasswordInput';
import RecoveryCodes from './RecoveryCodes';

const INIT: FormResult = {};

function Result({ state }: { state: FormResult }) {
  return (
    <>
      {state.error && <p className="acct-error" role="alert">{state.error}</p>}
      {state.message && <p className="acct-ok" role="status">{state.message}</p>}
    </>
  );
}

function CodeField({ id }: { id: string }) {
  return (
    <div className="field">
      <label htmlFor={id}>Authenticator code</label>
      <input id={id} name="code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required className="input" placeholder="6-digit code" />
    </div>
  );
}

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, INIT);
  return (
    <form action={action} className="acct-form" key={state.message ? 'done' : 'edit'}>
      <div className="field">
        <label htmlFor="cp-current">Current password</label>
        <PasswordInput id="cp-current" name="current" autoComplete="current-password" required />
      </div>
      <div className="field">
        <label htmlFor="cp-next">New password</label>
        <PasswordInput id="cp-next" name="next_password" autoComplete="new-password" required />
      </div>
      <div className="field">
        <label htmlFor="cp-confirm">Confirm new password</label>
        <PasswordInput id="cp-confirm" name="confirm" autoComplete="new-password" required />
      </div>
      <CodeField id="cp-code" />
      <Result state={state} />
      <button type="submit" className="btn btn--primary" disabled={pending}>{pending ? 'Saving...' : 'Change Password'}</button>
    </form>
  );
}

export function RecoveryCodesForm() {
  const [state, action, pending] = useActionState(regenerateRecoveryCodesAction, INIT);
  return (
    <>
      <form action={action} className="acct-form">
        <div className="field">
          <label htmlFor="rc-current">Current password</label>
          <PasswordInput id="rc-current" name="current" autoComplete="current-password" required />
        </div>
        <CodeField id="rc-code" />
        {!state.codes && <Result state={state} />}
        {state.error && state.codes && <Result state={state} />}
        <button type="submit" className="btn btn--ghost" disabled={pending}>{pending ? 'Working...' : 'Generate New Recovery Codes'}</button>
      </form>
      {state.codes && (
        <div style={{ marginTop: 16 }}>
          <RecoveryCodes codes={state.codes} />
        </div>
      )}
    </>
  );
}

export function SignOutOthersForm() {
  const [state, action, pending] = useActionState(signOutOtherSessionsAction, INIT);
  return (
    <form action={action} className="acct-form">
      <div className="field">
        <label htmlFor="so-current">Current password</label>
        <PasswordInput id="so-current" name="current" autoComplete="current-password" required />
      </div>
      <Result state={state} />
      <button type="submit" className="btn btn--ghost" disabled={pending}>{pending ? 'Working...' : 'Sign Out Other Sessions'}</button>
    </form>
  );
}
