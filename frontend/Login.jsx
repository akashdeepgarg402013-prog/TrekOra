import React, { useState, useEffect } from 'react';
import { supabase } from './supabase.js';
import './login.css';

export default function Login({ children }) {
    const [session, setSession] = useState(null);
    const [loading, setLoading] = useState(true);
    const [mode, setMode] = useState('login');
    const [guest, setGuest] = useState(false);
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        supabase.auth.getSession().then(({ data, error }) => {
            setSession(data?.session ?? null);
            if (error) setMessage(error.message);
            setLoading(false);
        }).catch(() => {
            setMessage('Unable to load session.');
            setLoading(false);
        });

        const { data } = supabase.auth.onAuthStateChange(
            (event, session) => {
                setSession(session);

                if (event === 'PASSWORD_RECOVERY') {
                    setMode('reset');
                    setPassword('');
                    setGuest(false);
                }

                if (event === 'SIGNED_OUT') {
                    setGuest(false);
                    setMode('login');
                }
            }
        );

        return () => data.subscription.unsubscribe();
    }, []);

    function changeMode(nextMode) {
        setMode(nextMode);
        setMessage('');
        setPassword('');
    }

    async function handleSubmit(e) {
        e.preventDefault();
        setBusy(true);
        setMessage('');

        try {
            let result;

            if (mode === 'register') {
                result = await supabase.auth.signUp({
                    email,
                    password,
                    options: {
                        data: { full_name: name.trim() },
                        emailRedirectTo: window.location.origin
                    }
                });

                if (!result.error) {
                    setMessage('Check your email to confirm your account.');
                }

            } else if (mode === 'login') {
                result = await supabase.auth.signInWithPassword({
                    email,
                    password
                });

            } else if (mode === 'forgot') {
                result = await supabase.auth.resetPasswordForEmail(
                    email,
                    { redirectTo: window.location.origin }
                );

                if (!result.error) {
                    setMessage('Check your email for the recovery link.');
                }

            } else if (mode === 'reset') {
                result = await supabase.auth.updateUser({
                    password
                });

                if (!result.error) {
                    await supabase.auth.signOut();
                    changeMode('login');
                    setMessage('Password updated. Please sign in again.');
                }
            }

            if (result?.error) {
                setMessage(result.error.message);
            }

        } catch {
            setMessage('Something went wrong. Please try again.');
        } finally {
            setBusy(false);
        }
    }

    async function logout() {
        const { error } = await supabase.auth.signOut();

        if (error) {
            alert(error.message);
            return;
        }

        setSession(null);
        setGuest(false);
        changeMode('login');
    }

    if (loading) {
        return <p>Loading Trekora...</p>;
    }

    if ((session || guest) && mode !== 'reset') {
        return (
            <>
                <button
                    onClick={logout}
                    style={{
                        position: 'fixed',
                        bottom: '20px',
                        right: '20px',
                        zIndex: 9999,
                        background: '#164c35',
                        color: 'white',
                        padding: '12px 24px',
                        border: 'none',
                        borderRadius: '8px',
                        cursor: 'pointer'
                    }}
                >
                    {guest ? 'Sign in' : 'Logout'}
                </button>

                {children}
            </>
        );
    }

    const titles = {
        login: 'Welcome back',
        register: 'Create your account',
        forgot: 'Forgot password?',
        reset: 'Set new password'
    };

    return (
        <div className="login-page">

            <aside>
                <span>Trekora.</span>
                <h2>Your next adventure starts here.</h2>
                <p>
                    Discover places. Find your people.
                    Travel together.
                </p>
            </aside>

            <section>
                <h1>{titles[mode]}</h1>

                <form onSubmit={handleSubmit}>

                    {mode === 'register' && (
                        <label>
                            Full Name
                            <input
                                type="text"
                                value={name}
                                onChange={e => setName(e.target.value)}
                                required
                                maxLength={80}
                                placeholder="Enter your name"
                            />
                        </label>
                    )}

                    {mode !== 'reset' && (
                        <label>
                            Email Address
                            <input
                                type="email"
                                value={email}
                                onChange={e => setEmail(e.target.value)}
                                required
                                placeholder="Enter your email"
                            />
                        </label>
                    )}

                    {mode !== 'forgot' && (
                        <label>
                            {mode === 'reset' ? 'New Password' : 'Password'}
                            <input
                                type="password"
                                value={password}
                                onChange={e => setPassword(e.target.value)}
                                required
                                minLength={8}
                                placeholder="Enter your password"
                            />
                        </label>
                    )}

                    <button type="submit" disabled={busy}>
                        {busy ? 'Please wait...' : {
                            login: 'Sign In',
                            register: 'Create Account',
                            forgot: 'Send Recovery Link',
                            reset: 'Update Password'
                        }[mode]}
                    </button>

                    {mode === 'login' && (
                        <>
                            <button type="button"
                                onClick={() => changeMode('register')}>
                                Create an account
                            </button>

                            <button type="button"
                                onClick={() => changeMode('forgot')}>
                                Forgot password?
                            </button>

                            <button type="button"
                                onClick={() => setGuest(true)}>
                                Continue as Guest
                            </button>
                        </>
                    )}

                    {mode !== 'login' && mode !== 'reset' && (
                        <button type="button"
                            onClick={() => changeMode('login')}>
                            Back to Sign In
                        </button>
                    )}

                </form>

                <p role="status">{message}</p>
            </section>
        </div>
    );
}