import React, { useState, useEffect } from 'react';
import { supabase } from './supabase.js';
import './login.css';

const options = {
    mood: [
        'Adventure', 'Relaxation', 'Spiritual',
        'Exploration', 'Romance'
    ],
    climate: [
        'Cold', 'Snowy', 'Pleasant',
        'Tropical', 'Warm'
    ],
    vibe: [
        'Peaceful', 'Energetic', 'Social',
        'Cultural', 'Nature'
    ]
};

function hasPreferences(preferences) {
    return Object.keys(options).every(key =>
        Array.isArray(preferences?.[key]) && preferences[key].some(value => options[key].includes(value))
    );
}

function usePreferences(metadata = {}) {
    const [preferences, setPreferences] = useState(() =>
        Object.fromEntries(Object.entries(options).map(([key, values]) =>
            [key, values.filter(value => Array.isArray(metadata.preferences?.[key]) &&
                metadata.preferences[key].includes(value))]
        ))
    );
    const [recommendations, setRecommendations] = useState(metadata.recommendations_enabled === true);

    function togglePreference(category, value) {
        setPreferences(previous => ({
            ...previous,

            [category]: previous[category].includes(value)
                ? previous[category].filter(item => item !== value)
                : [...previous[category], value]
        }));
    }

    return { preferences, recommendations, setRecommendations, togglePreference };
}

function TravelPreferences({ preferences, recommendations, setRecommendations, togglePreference }) {
    return <section className="trek-preferences">
        <h2>Travel preferences</h2>
        <p>Pick at least one option in each group.</p>
        {Object.entries(options).map(([category, values]) =>
            <fieldset className="trek-category" key={category}>
                <legend>{category}</legend>
                <div className="trek-options">
                    {values.map(value => <button type="button" key={value}
                        className="trek-option" aria-pressed={preferences[category].includes(value)}
                        onClick={() => togglePreference(category, value)}>{value}</button>)}
                </div>
            </fieldset>
        )}
        <label className="trek-consent"><input type="checkbox" checked={recommendations}
            onChange={event => setRecommendations(event.target.checked)} />
            Include me in future traveller matches based on these preferences.
        </label>
    </section>;
}

function CompleteProfile({ user, onSave, onLogout }) {
    const fields = usePreferences(user.user_metadata);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');

    async function save(event) {
        event.preventDefault();
        if (!hasPreferences(fields.preferences)) {
            setMessage('Select at least one mood, climate and vibe.');
            return;
        }
        setBusy(true);
        try {
            const { data, error } = await supabase.auth.updateUser({ data: {
                preferences: fields.preferences, recommendations_enabled: fields.recommendations
            } });
            if (error) throw error;
            onSave(data.user);
        } catch (error) {
            setMessage(error.message || 'Could not save preferences. Please try again.');
        } finally {
            setBusy(false);
        }
    }

    return <div className="trek-auth trek-profile-setup"><div className="trek-auth-panel">
        <form className="trek-auth-form" onSubmit={save}>
            <h1>Set up your travel profile</h1>
            <TravelPreferences {...fields} />
            {message && <p role="status" className="trek-message">{message}</p>}
            <button className="trek-primary" disabled={busy}>{busy ? 'Saving…' : 'Save preferences'}</button>
            <button type="button" className="trek-secondary" disabled={busy} onClick={onLogout}>Sign out</button>
        </form>
    </div></div>;
}

export default function Login({ children }) {

    const [mode, setMode] = useState('register');
    const [session, setSession] = useState(null);
    const [loading, setLoading] = useState(true);
    const [guest, setGuest] = useState(false);
    const [busy, setBusy] = useState(false);

    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [message, setMessage] = useState('');

    const signupPreferences = usePreferences();

    useEffect(() => {
        const { data } = supabase.auth.onAuthStateChange(
            (event, currentSession) => {

                setSession(currentSession);
                setLoading(false);

                if (event === 'PASSWORD_RECOVERY') {
                    setMode('reset');
                    setPassword('');
                    setGuest(false);
                }

                if (event === 'SIGNED_OUT') {
                    setMode('login');
                    setGuest(false);
                }
            }
        );

        return () => data.subscription.unsubscribe();
    }, []);

    function changeMode(newMode) {
        setMode(newMode);
        setMessage('');
        setPassword('');
    }

    async function handleSubmit(e) {
        e.preventDefault();
        setBusy(true);
        setMessage('');

        try {

            if (mode === 'register') {

                if (!name.trim()) {
                    throw new Error('Please enter your full name.');
                }

                if (!hasPreferences(signupPreferences.preferences)) {
                    throw new Error(
                        'Select at least one Mood, Climate and Vibe.'
                    );
                }

                const { error } = await supabase.auth.signUp({
                    email: email.trim(),
                    password,

                    options: {
                        emailRedirectTo: window.location.origin,

                        data: {
                            full_name: name.trim(),
                            preferences: signupPreferences.preferences,
                            recommendations_enabled: signupPreferences.recommendations
                        }
                    }
                });

                if (error) throw error;

                changeMode('login');
                setMessage(
                    'Check your email to confirm your account.'
                );

            } else if (mode === 'login') {

                const { error } =
                    await supabase.auth.signInWithPassword({
                        email: email.trim(),
                        password
                    });

                if (error) throw error;

            } else if (mode === 'forgot') {

                const { error } =
                    await supabase.auth.resetPasswordForEmail(
                        email.trim(),
                        {
                            redirectTo: window.location.origin
                        }
                    );

                if (error) throw error;

                setMessage('Password recovery link sent.');

            } else if (mode === 'reset') {

                const { error } =
                    await supabase.auth.updateUser({ password });

                if (error) throw error;

                changeMode('login');
                await supabase.auth.signOut();

                setMessage('Password updated. Please sign in.');
            }

        } catch (error) {
            setMessage(error.message || 'Something went wrong.');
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

    if (loading) {
        return <div className="trek-auth-loading">
            Loading Trekora...
        </div>;
    }

    if (session && mode !== 'reset' && !hasPreferences(session.user.user_metadata?.preferences)) {
        return <CompleteProfile key={session.user.id} user={session.user} onSave={user =>
            setSession(current => current?.user.id === user.id ? { ...current, user } : current)
        } onLogout={logout} />;
    }

    if ((session || guest) && mode !== 'reset') {
        return (
            <>
                {typeof children === 'function' ? children(session?.user ?? null) : children}

                <button
                    className="trek-auth-logout"
                    onClick={logout}
                >
                    {guest ? 'Sign In' : 'Logout'}
                </button>
            </>
        );
    }

    return (
        <div className="trek-auth">

            <div className="trek-auth-brand">

                <h1>Trekora.</h1>

                <h2>Your next adventure starts here.</h2>

                <p>
                    Discover places. Find your people.
                    Travel together.
                </p>

            </div>

            <div className="trek-auth-panel">

                <form
                    className="trek-auth-form trek-account-card" data-mode={mode}
                    onSubmit={handleSubmit}
                >

                    <h1>
                        {{
                            login: 'Welcome Back',
                            register: 'Create Your Account',
                            forgot: 'Forgot Password',
                            reset: 'Reset Password'
                        }[mode]}
                    </h1>

                    {['register', 'login'].includes(mode) && (
                        <div className="trek-auth-switch" aria-label="Account options" role="group">
                            {[['register', 'Create an Account'], ['login', 'Sign In']].map(([value, label]) =>
                                <button type="button" key={value} aria-pressed={mode === value}
                                    disabled={busy} onClick={() => changeMode(value)}>{label}</button>
                            )}
                        </div>
                    )}


                    {mode === 'register' && (
                        <label>
                            Full Name
                            <input
                                type="text"
                                placeholder="Your full name"
                                value={name}
                                onChange={e => setName(e.target.value)}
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
                                placeholder="Your email address"
                                value={email}
                                onChange={e => setEmail(e.target.value)}
                                required
                            />
                        </label>
                    )}

                    {mode !== 'forgot' && (
                        <label>
                            {mode === 'reset'
                                ? 'New Password'
                                : 'Password'}

                            <input
                                type="password"
                                placeholder="Your password"
                                value={password}
                                onChange={e => setPassword(e.target.value)}
                                minLength={mode === 'login' ? 1 : 8}
                                required
                            />
                        </label>
                    )}

                    {mode === 'register' && (
                        <TravelPreferences {...signupPreferences} />
                    )}

                    <button
                        className="trek-primary"
                        type="submit"
                        disabled={busy}
                    >
                        {busy ? 'Please wait...' : {
                            login: 'Sign In',
                            register: 'Create Account',
                            forgot: 'Send Recovery Link',
                            reset: 'Update Password'
                        }[mode]}
                    </button>

                    {message && (
                        <p className="trek-message" role="status">
                            {message}
                        </p>
                    )}

                    {['login', 'register'].includes(mode) ? (
                        <>
                            <button
                                type="button"
                                className="trek-secondary"
                                onClick={() => changeMode('forgot')}
                            >
                                Forgot Password?
                            </button>

                            <button
                                type="button"
                                className="trek-secondary"
                                onClick={() => setGuest(true)}
                            >
                                Continue as Guest
                            </button>

                        </>

                    ) : mode !== 'reset' && (

                        <button
                            type="button"
                            className="trek-secondary"
                            onClick={() => changeMode('login')}
                        >
                            Back to Sign In
                        </button>

                    )}

                </form>

            </div>

        </div>
    );
}