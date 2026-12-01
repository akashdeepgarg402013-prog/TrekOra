import React, { useState, useEffect } from 'react';
import { supabase } from './supabase.js';
import './login.css';

const preferenceOptions = {
    mood: ['Adventure', 'Relaxation', 'Spiritual', 'Exploration', 'Romance'],
    climate: ['Cold', 'Snowy', 'Pleasant', 'Tropical', 'Warm'],
    vibe: ['Peaceful', 'Energetic', 'Social', 'Cultural', 'Nature']
};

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

    const [preferences, setPreferences] = useState({
        mood: [],
        climate: [],
        vibe: []
    });

    const [recommendations, setRecommendations] = useState(false);

    useEffect(() => {
        const { data } = supabase.auth.onAuthStateChange(
            (event, session) => {
                setSession(session);
                setLoading(false);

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

    function togglePreference(category, value) {
        setPreferences(prev => ({
            ...prev,
            [category]: prev[category].includes(value)
                ? prev[category].filter(item => item !== value)
                : [...prev[category], value]
        }));
    }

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

                if (!name.trim()) {
                    setMessage('Please enter your name.');
                    return;
                }

                if (Object.values(preferences).some(p => !p.length)) {
                    setMessage('Select at least one preference from each category.');
                    return;
                }

                result = await supabase.auth.signUp({
                    email,
                    password,
                    options: {
                        data: {
                            full_name: name.trim(),
                            preferences,
                            recommendations_enabled: recommendations
                        },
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
        if (guest) {
            setGuest(false);
            changeMode('login');
            return;
        }

        const { error } = await supabase.auth.signOut();

        if (error) {
            alert(error.message);
            return;
        }

        setSession(null);
        changeMode('login');
    }

    if (loading) return <p>Loading Trekora...</p>;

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
                    {guest ? 'Sign In' : 'Logout'}
                </button>

                {children}
            </>
        );
    }

    const titles = {
        login: 'Welcome Back',
        register: 'Create Your Account',
        forgot: 'Forgot Password?',
        reset: 'Set New Password'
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
                                placeholder="Enter your name"
                                required
                                maxLength={80}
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
                                placeholder="Enter your email"
                                required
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
                                placeholder="Enter your password"
                                required
                                minLength={mode === 'login' ? 1 : 8}
                            />
                        </label>
                    )}

                    {mode === 'register' && (
                        <div className="travel-preferences">

                            <h3>Discover Your Travel Personality</h3>
                            <p>Select your travel preferences.</p>

                            {Object.entries(preferenceOptions).map(
                                ([category, options]) => (
                                    <div
                                        className="preference-category"
                                        key={category}
                                    >
                                        <h4>{category.toUpperCase()}</h4>

                                        <div className="preference-options">
                                            {options.map(option => (
                                                <button
                                                    key={option}
                                                    type="button"
                                                    aria-pressed={
                                                        preferences[category]
                                                            .includes(option)
                                                    }
                                                    className={
                                                        preferences[category]
                                                            .includes(option)
                                                            ? 'preference selected'
                                                            : 'preference'
                                                    }
                                                    onClick={() =>
                                                        togglePreference(
                                                            category,
                                                            option
                                                        )
                                                    }
                                                >
                                                    {option}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )
                            )}

                            <label className="recommendation-toggle">
                                <input
                                    type="checkbox"
                                    checked={recommendations}
                                    onChange={e =>
                                        setRecommendations(e.target.checked)
                                    }
                                />

                                Recommend travellers with similar preferences
                            </label>

                            <small>
                                You can choose whether to participate in
                                travel partner recommendations.
                            </small>

                        </div>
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
                            <button
                                type="button"
                                onClick={() => changeMode('register')}
                            >
                                Create an Account
                            </button>

                            <button
                                type="button"
                                onClick={() => changeMode('forgot')}
                            >
                                Forgot Password?
                            </button>

                            <button
                                type="button"
                                onClick={() => setGuest(true)}
                            >
                                Continue as Guest
                            </button>
                        </>
                    )}

                    {mode !== 'login' && mode !== 'reset' && (
                        <button
                            type="button"
                            onClick={() => changeMode('login')}
                        >
                            Back to Sign In
                        </button>
                    )}

                </form>

                <p role="status">{message}</p>
            </section>
        </div>
    );
}