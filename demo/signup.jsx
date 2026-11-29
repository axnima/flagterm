import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

function Signup() {
  const beta = new URLSearchParams(window.location.search).get('audience') === 'beta';
  const [config, setConfig] = useState(null);
  const { twoStep, buttonText, showPrivacyNote } = config ?? {};
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [subscribed, setSubscribed] = useState(false);

  useEffect(() => {
    fetch(beta ? '/api/flow?audience=beta' : '/api/flow')
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        setConfig(result);
      })
      .catch(error => setError(error.message));
  }, [beta]);

  useEffect(() => {
    if (step === 2) document.getElementById('name')?.focus();
  }, [step]);

  async function submit(event) {
    event.preventDefault();
    if (twoStep && step === 1) {
      setStep(2);
      return;
    }
    setError('');
    setSaving(true);
    try {
      const response = await fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name })
      });
      if (!response.ok) throw new Error((await response.json()).error);
      setSubscribed(true);
    } catch (error) {
      setError(error.message || 'Could not save the signup. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return <main>
    <div className="edition">Field Notes</div>
    <nav aria-label="Signup preview" className="preview">
      <a href="/" aria-current={beta ? undefined : 'page'}>Standard preview</a>
      <a href="/?audience=beta" aria-current={beta ? 'page' : undefined}>Beta preview</a>
    </nav>
    <h1>{subscribed ? 'You’re on the list.' : 'Join the mailing list.'}</h1>
    {subscribed ? <p role="status">We saved your signup for {email}.</p> : <>
      <p>Try joining a demo newsletter with a test email address.</p>
      {!config && !error && <p role="status">Checking signup flow…</p>}
      {showPrivacyNote && <p>This demo saves your email and name in a local database.</p>}
      {config && <form onSubmit={submit}>
        {twoStep && <p id="step" className="step">Step {step} of 2</p>}
        {(!twoStep || step === 1) && <label htmlFor="email">Email address
          <input id="email" type="email" autoComplete="email" maxLength={254} value={email}
            onChange={event => setEmail(event.target.value)} required />
        </label>}
        {(!twoStep || step === 2) && <label htmlFor="name">Name
          <input id="name" autoComplete="name" maxLength={100} value={name}
            onChange={event => setName(event.target.value)} required />
        </label>}
        <div className="actions">
          <button disabled={saving}>{saving ? 'Saving…' : twoStep && step === 1 ? 'Continue' : buttonText}</button>
          {twoStep && step === 2 && <button type="button" className="back" disabled={saving}
            onClick={() => { setError(''); setStep(1); }}>Back</button>}
        </div>
      </form>}
      {error && <p role="alert">{error}</p>}
    </>}
  </main>;
}

createRoot(document.getElementById('root')).render(<Signup />);
