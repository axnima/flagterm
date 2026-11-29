import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

const beta = new URLSearchParams(window.location.search).get('audience') === 'beta';

function Signup() {
  const [config, setConfig] = useState(null);
  const { twoStep, buttonText, headline, showPrivacyNote, topics = [] } = config ?? {};
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [interests, setInterests] = useState([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const emailStep = twoStep && step === 1;
  const detailsStep = !twoStep || step === 2;

  useEffect(() => {
    fetch(beta ? '/api/flow?audience=beta' : '/api/flow')
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        setConfig(result);
      })
      .catch(error => setError(error.message));
  }, []);

  useEffect(() => {
    if (step === 2) document.getElementById('name')?.focus();
  }, [step]);

  async function submit(event) {
    event.preventDefault();
    if (emailStep) {
      setStep(2);
      return;
    }
    setError('');
    setSaving(true);
    try {
      const response = await fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name, topics: interests })
      });
      if (!response.ok) throw new Error((await response.json()).error);
      setSubscribed(true);
    } catch (error) {
      setError(error.message || 'Could not save the signup. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return <>
    <header className="masthead">
      <a href={beta ? '/?audience=beta' : '/'}>Field Notes</a>
      <span>Newsletter signup</span>
    </header>
    <main className="edition">
      <figure className="cover">
        <img src="/field-notes.webp" alt="A person in a red jacket looks out over misty coastal hills." width="1024" height="1536" fetchPriority="high" />
        <figcaption>After the rain</figcaption>
      </figure>
      <section className="signup" aria-labelledby="signup-title">
        <h1 id="signup-title">{subscribed ? 'You’re on the list.' : headline || 'A little more curiosity.'}</h1>
        {subscribed ? <p className="receipt" role="status">Signup saved for <strong>{email}</strong>.</p> : <>
          <p className="intro">An independent newsletter about design, places, and culture.</p>
          {!config && !error && <p role="status">Loading signup…</p>}
          {config && <form onSubmit={submit} aria-busy={saving}>
            {twoStep && <p className="step">Step {step} of 2 <span>{emailStep ? 'Your email' : 'Your profile'}</span></p>}
            {(!twoStep || emailStep) && <label className="field" htmlFor="email">Email address
              <input id="email" type="email" autoComplete="email" placeholder="you@example.com" maxLength={254} value={email}
                onChange={event => setEmail(event.target.value)} required />
            </label>}
            {detailsStep && <label className="field" htmlFor="name">Name
              <input id="name" autoComplete="name" placeholder="Your name" maxLength={100} value={name}
                onChange={event => setName(event.target.value)} required />
            </label>}
            {detailsStep && topics.length > 0 && <fieldset>
              <legend>What would you like to read? <span>(optional)</span></legend>
              <div className="topics">
                {topics.map(topic => <label className="topic" key={topic}>
                  <input type="checkbox" name="topics" value={topic} checked={interests.includes(topic)}
                    onChange={event => setInterests(event.target.checked
                      ? [...interests, topic] : interests.filter(interest => interest !== topic))} />
                  {topic}
                </label>)}
              </div>
            </fieldset>}
            <div className="actions">
              {twoStep && step === 2 && <button type="button" className="back" disabled={saving}
                onClick={() => { setError(''); setStep(1); }}>Back</button>}
              <button className="submit" disabled={saving}>{saving ? 'Saving…' : emailStep ? 'Continue' : buttonText}</button>
            </div>
          </form>}
          {error && <p role="alert">{error}</p>}
          <p className="footnote">{showPrivacyNote ? 'Use a test address. Your details stay in this demo’s local database.' : 'Use a test email address for this demo.'}</p>
        </>}
      </section>
    </main>
  </>;
}

createRoot(document.getElementById('root')).render(<Signup />);
