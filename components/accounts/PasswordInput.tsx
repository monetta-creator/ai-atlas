'use client';

import { useState } from 'react';

// A password input with a Show/Hide toggle.
export default function PasswordInput({
  id, name, autoComplete, value, onChange, placeholder, required,
}: {
  id: string;
  name?: string;
  autoComplete: string;
  value?: string;
  onChange?: (v: string) => void;
  placeholder?: string;
  required?: boolean;
}) {
  const [show, setShow] = useState(false);
  const controlled = value !== undefined;
  return (
    <div className="acct-pwrow">
      <input
        id={id}
        name={name}
        type={show ? 'text' : 'password'}
        autoComplete={autoComplete}
        placeholder={placeholder}
        required={required}
        className="input"
        {...(controlled ? { value, onChange: (e) => onChange?.(e.target.value) } : {})}
      />
      <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShow((s) => !s)} aria-pressed={show}>
        {show ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}
