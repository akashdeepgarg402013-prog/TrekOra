import React, { useState, useEffect } from 'react';
import { login, register, getSession, forgotPassword } from './auth.js';
import { supabase } from './supabase.js';
import './login.css';

export default function Login({ children }) {
    const [session, setSession] = useState(null);
    const [loading, setLoading] = useState(true);
    const [signup, setSignup] = useState(false);
    const [guest, setGuest] = useState(false);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        getSession().then(({ data }) => {
            setSession(data.session);
            setLoading(false);
        });

        const { data } = supabase.auth.onAuthStateChange(
            (_, session) => setSession(session)
        );

        return () => data.subscription.unsubscribe();
    }, []);

    async function handleSubmit(e) {
        e.preventDefault();
        setBusy(true);
        setMessage('');

        try {
            const { error } = signup
                ? await register(email, password)
                : await login(email, password);

            if (error) setMessage(error.message);
            else if (signup)
                setMessage('Check your email to verify your account.');
        } catch {
            setMessage('Something went wrong. Please try again.');
        } finally {
            setBusy(false);
        }
    }

    async function resetPassword() {
        if (!email) {
            setMessage('Enter your email first.');
            return;
        }

        const { error } = await forgotPassword(email);
        setMessage(error ? error.message : 'Check your recovery email.');
    }

    if (loading) return <p>Loading Trackora...</p>;
    if (session || guest) return children;

    return (
        <div className="login-page">
            <aside>
                <span>Trackora.</span>
                <h2>Your next adventure starts here.</h2>
            </aside>

            <section>
                <h1>{signup ? 'Create account' : 'Welcome back'}</h1>

                <form onSubmit={handleSubmit}>
                    <label>Email
                        <input type="email" required
                            value={email}
                            onChange={e => setEmail(e.target.value)} />
                    </label>

                    <label>Password
                        <input type="password" required minLength={6}
                            value={password}
                            onChange={e => setPassword(e.target.value)} />
                    </label>

                    <button disabled={busy} type="submit">
                        {busy ? 'Please wait...' :
                            signup ? 'Register' : 'Sign in'}
                    </button>

                    <button type="button"
                        onClick={() => setSignup(!signup)}>
                        {signup ? 'Already have an account?' :
                            'Create an account'}
                    </button>

                    <button type="button" onClick={resetPassword}>
                        Forgot password?
                    </button>

                    <button type="button" onClick={() => setGuest(true)}>
                        Continue as guest
                    </button>
                </form>

                <p role="status">{message}</p>
            </section>
        </div>
    );
}