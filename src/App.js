import React, { useEffect, Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import './App.css';

import ChatWidget from './ChatWidget';

// Lazy load components
const Login = lazy(() => import('./Login'));
const UserProfile = lazy(() => import('./UserProfile'));
const TripPlan = lazy(() => import('./TripPlan'));

function App() {
    return (
        <Router>
            <div className="App">
                <Suspense fallback={
                    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', background: '#FDFCF8' }}>
                        <div style={{ fontSize: '1.5rem', color: '#597E52', fontFamily: 'Outfit, sans-serif' }}>
                            Loading your journey... 🌿
                        </div>
                    </div>
                }>
                    <Routes>
                        <Route path="/wizard" element={<RedirectToWizardModal />} />
                        <Route path="/trip-plan" element={<TripPlan />} />
                        <Route path="/plan" element={<TripPlan />} />
                        <Route path="/profile" element={<UserProfile />} />
                        <Route path="/login" element={<Login />} />
                        {/* Redirect to home.html for root path */}
                        <Route path="/" element={<RedirectToHome />} />
                    </Routes>
                </Suspense>
                <ChatWidget />
            </div>
        </Router>
    );
}

// Redirect to home.html with popup wizard trigger (preserving query flags like ?edit=true)
function RedirectToWizardModal() {
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        params.set('openWizard', 'true');
        window.location.href = `/home.html?${params.toString()}`;
    }, []);
    return <div>Opening trip planner... 🧭</div>;
}

// Component to redirect to home.html
function RedirectToHome() {
    useEffect(() => {
        window.location.href = '/home.html';
    }, []);
    return <div>Redirecting to home page...</div>;
}

export default App;
