import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link, useNavigate } from 'react-router-dom';
import {
    FaCalendarAlt,
    FaMapMarkedAlt,
    FaRobot,
    FaCar,
    FaClock,
    FaMapPin,
    FaWallet,
    FaUsers,
    FaStar,
    FaLightbulb,
    FaRedo,
    FaChevronDown,
    FaChevronUp,
    FaRoute,
    FaCompressAlt,
    FaExpandAlt,
    FaCompass,
    FaGoogle,
    FaDirections,
    FaUtensils,
    FaHotel,
    FaExchangeAlt,
    FaTrashAlt,
    FaPlus,
    FaExclamationTriangle,
    FaTimes
} from 'react-icons/fa';
import {
    getStoredTripPlan,
    getStoredUserProfile,
    generateTripPlan,
    buildAndSaveUserProfile,
    migrateOrHydrateTripPlan,
    swapDayAttractionInTripPlan,
    updateDayMealInTripPlan,
    updateDayStayInTripPlan
} from './services/scoringService';
import TripMap from './TripMap';
import './TripPlan.css';

const getRestaurantDisplayMeta = (rest) => {
    const tags = rest?.foodTags || [];
    const isHoursUnverified = rest?.hoursStatus === 'unverified' || !rest?.openingHours;
    const isClosed = rest?.hoursStatus === 'closed' || rest?.isOpenAtLunch === false;
    const hoursDisplay = isHoursUnverified
        ? 'Hours not verified'
        : (rest?.hoursLabel || rest?.openingHours);
    const isPureVegKitchen = rest?.isPureVegKitchen === true
        || rest?.kitchenType === 'Pure Veg Kitchen'
        || (tags.some((t) => t.toLowerCase() === 'pure veg')
            && !tags.some((t) => t.toLowerCase() === 'non-veg' || t.toLowerCase().includes('veg options')));

    return {
        isHoursUnverified,
        isClosed,
        hoursDisplay,
        isPureVegKitchen,
        shortKitchenLabel: isPureVegKitchen ? 'Pure Veg Kitchen' : 'Veg Options Available · Mixed Kitchen',
        fullKitchenLabel: isPureVegKitchen
            ? 'Pure Veg Kitchen'
            : 'Veg Options Available · Mixed Kitchen — Non-Veg also served'
    };
};

const TripPlan = ({ tripPlanData = null }) => {
    const navigate = useNavigate();
    const [tripPlan, setTripPlan] = useState(() => (
        tripPlanData ? migrateOrHydrateTripPlan(tripPlanData) : null
    ));
    const [activeTab, setActiveTab] = useState('itinerary'); // 'itinerary' | 'map' | 'ai_guide'
    const [activeDayIndex, setActiveDayIndex] = useState(0);
    const [showAllDays, setShowAllDays] = useState(false);
    const [expandedActivities, setExpandedActivities] = useState({});
    const [focusedPlaceOnMap, setFocusedPlaceOnMap] = useState(null);
    const [aiQuery, setAiQuery] = useState('');
    const [aiResponses, setAiResponses] = useState([
        {
            role: 'assistant',
            text: 'Namaste! 🙏 I am your AI Travel Guide for your Eastern Uttar Pradesh journey. Ask me anything about tourist places, temple timings, waterfall trails, boat rides, or photography spots!'
        }
    ]);
    const [isAiLoading, setIsAiLoading] = useState(false);
    const [isLoadingPlan, setIsLoadingPlan] = useState(true);
    const [selectedPhotoIndex, setSelectedPhotoIndex] = useState({});
    const [lightboxData, setLightboxData] = useState(null);
    const [pickerModal, setPickerModal] = useState(null); // { type: 'attraction' | 'meal' | 'stay', dayNumber, activityId?, broadenSearch? }

    useEffect(() => {
        if (tripPlanData) {
            setTripPlan(migrateOrHydrateTripPlan(tripPlanData));
        }
    }, [tripPlanData]);

    // Keyboard navigation for Lightbox and Picker Modal
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (pickerModal && e.key === 'Escape') {
                setPickerModal(null);
                return;
            }
            if (!lightboxData || !lightboxData.isOpen) return;
            if (e.key === 'Escape') {
                setLightboxData(null);
            } else if (e.key === 'ArrowLeft') {
                setLightboxData(prev => ({
                    ...prev,
                    activeIndex: (prev.activeIndex - 1 + prev.images.length) % prev.images.length
                }));
            } else if (e.key === 'ArrowRight') {
                setLightboxData(prev => ({
                    ...prev,
                    activeIndex: (prev.activeIndex + 1) % prev.images.length
                }));
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [lightboxData, pickerModal]);

    useEffect(() => {
        if (!tripPlan) {
            const storedPlan = getStoredTripPlan();
            if (storedPlan) {
                setTripPlan(migrateOrHydrateTripPlan(storedPlan));
            } else {
                const storedProfile = getStoredUserProfile();
                if (storedProfile && storedProfile.formData) {
                    let activeProf = storedProfile;
                    if (!activeProf.topDestination || !activeProf.rankedDestinations || !activeProf.tripPlan) {
                        try {
                            activeProf = buildAndSaveUserProfile(storedProfile.formData);
                        } catch (e) {
                            console.error('Error rebuilding profile:', e);
                        }
                    }
                    const generated = activeProf.tripPlan
                        ? migrateOrHydrateTripPlan(activeProf.tripPlan)
                        : generateTripPlan(storedProfile.formData);
                    setTripPlan(generated);
                } else {
                    // Safe default fallback for Eastern UP 2-day circuit
                    const defaultPlan = generateTripPlan({
                        people: 2,
                        groupType: 'couple',
                        landscapes: ['waterfalls', 'spiritual'],
                        foodPreference: 'Any',
                        budget: 'budget',
                        transport: 'cab',
                        days: 3,
                        pickupLocation: 'Varanasi'
                    });
                    setTripPlan(defaultPlan);
                }
            }
        }
        setIsLoadingPlan(false);
    }, [tripPlan]);

    // Expand all activities by default on day switch
    useEffect(() => {
        if (tripPlan && tripPlan.itinerary) {
            const initialExpanded = {};
            tripPlan.itinerary.forEach((d) => {
                d.activities.forEach((act) => {
                    initialExpanded[act.id] = true;
                });
            });
            setExpandedActivities(initialExpanded);
        }
    }, [tripPlan]);

    const toggleActivityExpand = (actId) => {
        setExpandedActivities((prev) => ({
            ...prev,
            [actId]: !prev[actId]
        }));
    };

    const toggleExpandAllInDay = (dayObj) => {
        const allExpanded = dayObj.activities.every((act) => expandedActivities[act.id]);
        const next = { ...expandedActivities };
        dayObj.activities.forEach((act) => {
            next[act.id] = !allExpanded;
        });
        setExpandedActivities(next);
    };

    const handleSwapAttraction = (dayNumber, currentActivityId, replacementObj) => {
        if (!tripPlan || !replacementObj) return;
        const candidate = replacementObj.candidate || replacementObj;
        const updated = swapDayAttractionInTripPlan(tripPlan, dayNumber, currentActivityId, candidate);
        setTripPlan(updated);
        setPickerModal(null);
    };

    const handleSelectMeal = (dayNumber, restaurantObj) => {
        const updated = updateDayMealInTripPlan(tripPlan, dayNumber, restaurantObj);
        setTripPlan(updated);
        setPickerModal(null);
    };

    const handleRemoveMeal = (dayNumber) => {
        const updated = updateDayMealInTripPlan(tripPlan, dayNumber, null);
        setTripPlan(updated);
    };

    const handleSelectStay = (dayNumber, hotelObj) => {
        const updated = updateDayStayInTripPlan(tripPlan, dayNumber, hotelObj);
        setTripPlan(updated);
        setPickerModal(null);
    };

    const handleRemoveStay = (dayNumber) => {
        const updated = updateDayStayInTripPlan(tripPlan, dayNumber, null);
        setTripPlan(updated);
    };

    const handleViewOnMap = (placeName = null, dayNumber = 1) => {
        setActiveTab('map');
        if (dayNumber && dayNumber >= 1) {
            setActiveDayIndex(dayNumber - 1);
        }
        setFocusedPlaceOnMap(placeName);
        setTimeout(() => {
            const mapElem = document.getElementById('trip-map-section');
            if (mapElem) {
                mapElem.scrollIntoView({ behavior: 'smooth', block: 'start' });
            } else {
                window.scrollTo({ top: 380, behavior: 'smooth' });
            }
        }, 80);
    };

    const handleAskAiGuide = (placeName) => {
        const prompt = `What are the best insider tips and optimal times to visit ${placeName}?`;
        setActiveTab('ai_guide');
        handleSendAiQuery(prompt);
    };

    const handleSendAiQuery = (customPrompt = null) => {
        const queryText = customPrompt || aiQuery;
        if (!queryText.trim()) return;

        const newChat = [...aiResponses, { role: 'user', text: queryText }];
        setAiResponses(newChat);
        if (!customPrompt) setAiQuery('');
        setIsAiLoading(true);

        setTimeout(() => {
            let reply = `Here are personalized recommendations for your trip to ${tripPlan?.summary?.routeCircuitString || 'Eastern UP'}:\n\n`;
            const lower = queryText.toLowerCase();

            if (lower.includes('aarti') || lower.includes('dashashwamedh')) {
                reply += `✨ **Dashashwamedh Ganga Aarti Tips**:\n- Arrive at Dashashwamedh Ghat by 5:30 PM (or book a wooden rowboat in advance by 5:15 PM).\n- Best viewpoint: From the river facing the 7 brass podiums.\n- Winter timing: 6:00 PM – 7:15 PM; Summer timing: 6:45 PM – 8:00 PM.`;
            } else if (lower.includes('breakfast') || lower.includes('food') || lower.includes('eat')) {
                reply += `🍲 **Must-Try Culinary Picks**:\n- **Varanasi**: Ram Bhandar (Poori-Bhaji & Jalebi), Blue Lassi, Keshari Satvik Thali.\n- **Prayagraj**: Netram Pure Ghee Kachori, Hari Ram Samosas, Dehati Rasgulle.\n- **Mirzapur**: Chunar Litti Chokha, Vindhyachal Pure Ghee Pedas.`;
            } else if (lower.includes('temple') || lower.includes('dress') || lower.includes('guidelines') || lower.includes('clothes')) {
                reply += `🙏 **Temple & Cultural Guidelines**:\n- Modest dress is recommended (shoulders and knees covered).\n- Slip-on footwear is best since shoes are removed outside temple gates.\n- Electronics/leather belts are prohibited inside the inner sanctum of Kashi Vishwanath; lockers are available at the corridor gates.`;
            } else if (lower.includes('waterfall') || lower.includes('wyndham') || lower.includes('sirsi')) {
                reply += `🌊 **Waterfalls & Hiking Tips**:\n- Best season: Post-monsoon through spring (August to March).\n- Wear shoes with firm rubber grip as the sandstone rocks can be slippery.\n- Carry drinking water and snacks. Avoid swimming in deep reservoir zones.`;
            } else {
                reply += `🧭 Based on your ${tripPlan?.summary?.durationDays || 3}-day ${tripPlan?.summary?.budget || 'budget'} itinerary across ${tripPlan?.summary?.routeCircuitString}:\n- All activities are planned geographically to minimize travel time.\n- Private cabs offer door-to-door convenience for hills and waterfalls, while battery e-rickshaws are ideal in Varanasi and Prayagraj streets.`;
            }

            setAiResponses([...newChat, { role: 'assistant', text: reply }]);
            setIsAiLoading(false);
        }, 600);
    };

    if (!tripPlan) {
        if (isLoadingPlan) {
            return (
                <div className="trip-plan-loading">
                    <div className="trip-plan-spinner">🌿</div>
                    <h2>Loading Your Personalized Trip Plan...</h2>
                    <p>Curating your day-by-day sightseeing itinerary & tourist attractions ✨</p>
                </div>
            );
        }

        return (
            <div className="trip-plan-loading">
                <div className="trip-plan-spinner">🧭</div>
                <h2>No active trip plan found.</h2>
                <p>Answer a few quick travel preferences to generate your personalized itinerary.</p>
                <button onClick={() => navigate('/wizard')} className="trip-plan-btn primary" style={{ marginTop: '16px' }}>
                    <FaCompass /> Plan a New Trip
                </button>
            </div>
        );
    }

    const { summary, itinerary, mapRoute, aiGuideContext } = tripPlan;
    const currentDay = itinerary[activeDayIndex] || itinerary[0];

    return (
        <div className="trip-plan-wrapper">
            {/* Top Header Navbar */}
            <header className="trip-plan-header-nav">
                <div className="nav-brand">
                    <Link to="/home.html" className="brand-link">
                        🌿 <span>India Tourist</span> • UP Circuit
                    </Link>
                </div>
                <div className="nav-actions">
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        className="trip-plan-nav-btn secondary"
                        title="Return 1 step back"
                        style={{ cursor: 'pointer', border: 'none' }}
                    >
                        ← Return 1 Step
                    </button>
                    <Link to="/wizard?edit=true" className="trip-plan-nav-btn secondary">
                        <FaRedo /> Edit Questionnaire
                    </Link>
                    <Link to="/profile" className="trip-plan-nav-btn outline">
                        <FaUsers /> Profile
                    </Link>
                </div>
            </header>

            <main className="trip-plan-container">
                {/* 1. Trip Plan Hero & Summary Badges */}
                <motion.section
                    className="trip-plan-hero-card"
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35 }}
                >
                    <div className="hero-badge-strip">
                        <span className="hero-main-badge">✨ Your Personalized Trip Plan</span>
                        <span className="hero-id-badge">ID: {tripPlan.id.replace('tripplan_', '#UP-')}</span>
                    </div>

                    <h1 className="hero-title">
                        {summary.durationDays}-Day Curated Journey through Eastern Uttar Pradesh
                    </h1>

                    {/* Summary Parameters Strip */}
                    <div className="summary-chips-grid">
                        <div className="summary-chip">
                            <span className="chip-icon"><FaUsers style={{ color: '#597E52' }} /></span>
                            <div className="chip-text">
                                <span className="chip-label">Travelers</span>
                                <span className="chip-val">{summary.travelersLabel} ({summary.groupTypeLabel})</span>
                            </div>
                        </div>

                        <div className="summary-chip">
                            <span className="chip-icon"><FaCalendarAlt style={{ color: '#0277BD' }} /></span>
                            <div className="chip-text">
                                <span className="chip-label">Duration</span>
                                <span className="chip-val">{summary.durationLabel}</span>
                            </div>
                        </div>

                        <div className="summary-chip">
                            <span className="chip-icon"><FaWallet style={{ color: '#F57C00' }} /></span>
                            <div className="chip-text">
                                <span className="chip-label">Budget Preference</span>
                                <span className="chip-val">{summary.budgetLabel.split(' (')[0]} (Preference)</span>
                            </div>
                        </div>

                        <div className="summary-chip">
                            <span className="chip-icon"><FaCar style={{ color: '#6A1B9A' }} /></span>
                            <div className="chip-text">
                                <span className="chip-label">Transport</span>
                                <span className="chip-val">{summary.transportLabel}</span>
                            </div>
                        </div>

                        <div className="summary-chip">
                            <span className="chip-icon"><FaUtensils style={{ color: '#E65100' }} /></span>
                            <div className="chip-text">
                                <span className="chip-label">Food Pref</span>
                                <span className="chip-val">{summary.foodPreference || 'Any'}</span>
                            </div>
                        </div>

                        <div className="summary-chip">
                            <span className="chip-icon"><FaMapPin style={{ color: '#2E7D32' }} /></span>
                            <div className="chip-text">
                                <span className="chip-label">Pickup Hub</span>
                                <span className="chip-val">{summary.pickupLocation || 'Varanasi'}</span>
                            </div>
                        </div>
                    </div>

                    {/* Route & Interests Banner */}
                    <div className="route-interests-banner">
                        <div className="route-banner-item">
                            <span className="route-label"><FaRoute /> Recommended Route:</span>
                            <span className="route-circuit-val">{summary.routeCircuitString}</span>
                        </div>
                        <div className="interests-banner-item">
                            <span className="interests-label">Interests:</span>
                            <div className="interests-pills-list">
                                {summary.interestLabels.map((lbl, i) => (
                                    <span key={i} className="interest-pill-chip">✦ {lbl}</span>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* Transparent Group & Per-Person Cost Breakdown */}
                    {(() => {
                        const sightseeingCost = summary.costBreakdown?.sightseeing ?? 0;
                        const hasAnyMeal = itinerary.some((d) => Boolean(d.selectedMeal));
                        const hasAnyStay = itinerary.some((d) => Boolean(d.selectedStay));
                        const foodIncluded = summary.costBreakdown?.foodIncluded ?? (hasAnyMeal || (summary.costBreakdown?.food ?? 0) > 0);
                        const accommodationIncluded = summary.costBreakdown?.accommodationIncluded ?? (hasAnyStay || (summary.costBreakdown?.accommodation ?? 0) > 0);

                        return (
                            <div className="hero-cost-breakdown-panel">
                                <div className="cost-breakdown-grid">
                                    <div className="cost-cat-pill">
                                        <span className="cost-cat-label">🚗 Transport</span>
                                        <span className="cost-cat-val">₹{(summary.costBreakdown?.transport ?? 0).toLocaleString('en-IN')}</span>
                                    </div>
                                    <div className="cost-cat-pill">
                                        <span className="cost-cat-label">🏛️ Sightseeing</span>
                                        <span className="cost-cat-val">
                                            {sightseeingCost === 0 ? 'Free (₹0)' : `₹${sightseeingCost.toLocaleString('en-IN')}`}
                                        </span>
                                    </div>
                                    <div className="cost-cat-pill">
                                        <span className="cost-cat-label">🍴 Food (Est.)</span>
                                        <span className={`cost-cat-val ${!foodIncluded ? 'not-included' : ''}`}>
                                            {foodIncluded ? `₹${(summary.costBreakdown?.food ?? 0).toLocaleString('en-IN')}` : 'Not included'}
                                        </span>
                                    </div>
                                    <div className="cost-cat-pill">
                                        <span className="cost-cat-label">🏨 Accommodation (Est.)</span>
                                        <span className={`cost-cat-val ${!accommodationIncluded ? 'not-included' : ''}`}>
                                            {accommodationIncluded ? `₹${(summary.costBreakdown?.accommodation ?? 0).toLocaleString('en-IN')}` : 'Not included'}
                                        </span>
                                    </div>
                                </div>

                                <div className="hero-cost-footer">
                                    <div className="cost-totals-pair">
                                        <div className="cost-info-group">
                                            <span className="cost-label">Est. Group Total (Whole Trip · {summary.travelers} Traveler{summary.travelers > 1 ? 's' : ''}):</span>
                                            <span className="cost-amount">{summary.estimatedTotalCost.formatted}</span>
                                        </div>
                                        <div className="cost-per-person-chip">
                                            Est. ₹{(summary.costBreakdown?.perPerson ?? summary.budgetPerPerson ?? 0).toLocaleString('en-IN')} / person (whole trip)
                                        </div>
                                    </div>
                                    <span className="cost-breakdown-hint">
                                        Live sum of current transport, sightseeing, meals &amp; overnight room selections (Demo Data estimates where marked).
                                    </span>
                                </div>
                            </div>
                        );
                    })()}
                </motion.section>

                {/* 2. Sub-module Navigation Tabs */}
                <nav className="trip-plan-subnav">
                    <button
                        type="button"
                        className={`subnav-tab ${activeTab === 'itinerary' ? 'active' : ''}`}
                        onClick={() => setActiveTab('itinerary')}
                    >
                        <FaCalendarAlt />
                        <span>Day-by-Day Itinerary</span>
                    </button>

                    <button
                        type="button"
                        className={`subnav-tab ${activeTab === 'map' ? 'active' : ''}`}
                        onClick={() => setActiveTab('map')}
                    >
                        <FaMapMarkedAlt />
                        <span>Map & Route</span>
                    </button>

                    <button
                        type="button"
                        className={`subnav-tab ${activeTab === 'ai_guide' ? 'active' : ''}`}
                        onClick={() => setActiveTab('ai_guide')}
                    >
                        <FaRobot />
                        <span>AI Travel Guide</span>
                    </button>
                </nav>

                {/* ============================================================ */}
                {/* 3. TAB 1: DAY-BY-DAY ITINERARY */}
                {/* ============================================================ */}
                {activeTab === 'itinerary' && (
                    <motion.div
                        key="tab-itinerary"
                        initial={{ opacity: 0, y: 15 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.3 }}
                        className="itinerary-tab-content"
                    >
                        {/* Day Selector Strip */}
                        <div className="itinerary-day-selector-bar">
                            <div className="day-pills-row">
                                {itinerary.map((d, idx) => (
                                    <button
                                        key={d.day}
                                        type="button"
                                        className={`itinerary-day-pill ${idx === activeDayIndex && !showAllDays ? 'active' : ''}`}
                                        onClick={() => {
                                            setActiveDayIndex(idx);
                                            setShowAllDays(false);
                                        }}
                                    >
                                        <span className="pill-day-number">Day {d.day}</span>
                                        <span className="pill-destination-name">{d.destination.split(' ')[0]}</span>
                                    </button>
                                ))}
                            </div>

                            <button
                                type="button"
                                className="view-mode-toggle-btn"
                                onClick={() => setShowAllDays(!showAllDays)}
                            >
                                {showAllDays ? <FaCompressAlt /> : <FaExpandAlt />}
                                <span>{showAllDays ? 'Focus Single Day' : `View All ${itinerary.length} Days`}</span>
                            </button>
                        </div>

                        {/* List of Day Cards */}
                        <div className="itinerary-days-container">
                            {(showAllDays ? itinerary : [currentDay]).map((dayObj) => (
                                <article key={dayObj.day} className="day-itinerary-card">
                                    {/* Day Header */}
                                    <div className="day-card-header">
                                        <div className="day-header-left">
                                            <span className="day-counter-badge">
                                                DAY {dayObj.day} OF {itinerary.length} • {dayObj.destination}
                                            </span>
                                            <h2 className="day-main-title">{dayObj.title}</h2>
                                            <p className="day-theme-line">
                                                <strong>Primary Focus:</strong> {dayObj.theme}
                                            </p>
                                        </div>

                                        <div className="day-header-right">
                                            <button
                                                type="button"
                                                className="day-collapse-toggle-btn"
                                                onClick={() => toggleExpandAllInDay(dayObj)}
                                            >
                                                {dayObj.activities.every(act => expandedActivities[act.id]) ? 'Collapse Day' : 'Expand Day'}
                                            </button>
                                        </div>
                                    </div>

                                    {/* Day Logistics Summary Bar */}
                                    <div className="day-quick-stats-row">
                                        <div className="quick-stat-item">
                                            <FaCompass className="stat-icon-hotel" />
                                            <div>
                                                <span className="stat-label">Sightseeing Total</span>
                                                <span className="stat-val">
                                                    {dayObj.daySummary.sightseeingCount ?? dayObj.daySummary.touristSpotsCovered?.length ?? dayObj.activities.length} Places
                                                    {dayObj.daySummary.totalSightseeingDuration ? ` • ${dayObj.daySummary.totalSightseeingDuration}` : ''}
                                                </span>
                                            </div>
                                        </div>
                                        <div className="quick-stat-item">
                                            <FaCar className="stat-icon-transit" />
                                            <div>
                                                <span className="stat-label">Approx. Route Distance</span>
                                                <span className="stat-val">{dayObj.daySummary.totalDistance} ({dayObj.daySummary.totalTravelTime})</span>
                                            </div>
                                        </div>
                                        <div className="quick-stat-item">
                                            <FaWallet className="stat-icon-cost" />
                                            <div>
                                                <span className="stat-label">Est. Day Total ({summary.travelers} {summary.travelers === 1 ? 'person' : 'people'})</span>
                                                <span className="stat-val">₹{(dayObj.daySummary.estimatedDayCost || 0).toLocaleString('en-IN')}</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Structured Activity Timeline */}
                                    <div className="activity-timeline">
                                        {dayObj.activities.map((act, actIdx) => {
                                            const isExpanded = expandedActivities[act.id] !== false;
                                            return (
                                                <div key={act.id} className={`activity-timeline-item ${act.category}`}>
                                                    {/* Timeline Node */}
                                                    <div className="timeline-node">
                                                        <span className="node-icon">{act.icon}</span>
                                                        {actIdx < dayObj.activities.length - 1 && <span className="node-line" />}
                                                    </div>

                                                    {/* Activity Card Body */}
                                                    <div className="activity-content-box">
                                                        {/* Activity Header Row */}
                                                        <div className="activity-card-header" onClick={() => toggleActivityExpand(act.id)}>
                                                            <div className="act-header-left">
                                                                <div className="act-time-slot">
                                                                    <FaClock /> {act.timeSlot}
                                                                </div>
                                                                <h3 className="act-title">{act.activity}</h3>
                                                                <div className="act-location-line">
                                                                    <span className="act-loc-text">
                                                                        <FaMapPin /> {act.place} • {act.destination.split(' ')[0]}
                                                                    </span>
                                                                    <a
                                                                        href={act.googleImagesUrl || `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(act.place + ' ' + act.destination + ' Uttar Pradesh')}`}
                                                                        target="_blank"
                                                                        rel="noopener noreferrer"
                                                                        className="act-google-img-link"
                                                                        onClick={(e) => e.stopPropagation()}
                                                                        title={`View real live Google Images of ${act.place}`}
                                                                    >
                                                                        <FaGoogle /> Real Google Images ↗
                                                                    </a>
                                                                </div>
                                                            </div>

                                                            <div className="act-header-right">
                                                                <span className={`act-category-pill ${act.category}`}>
                                                                    {act.categoryLabel}
                                                                </span>
                                                                <button type="button" className="act-accordion-btn">
                                                                    {isExpanded ? <FaChevronUp /> : <FaChevronDown />}
                                                                </button>
                                                            </div>
                                                        </div>

                                                        {/* Collapsible Details */}
                                                        <AnimatePresence>
                                                            {isExpanded && (
                                                                <motion.div
                                                                    initial={{ opacity: 0, height: 0 }}
                                                                    animate={{ opacity: 1, height: 'auto' }}
                                                                    exit={{ opacity: 0, height: 0 }}
                                                                    transition={{ duration: 0.2 }}
                                                                    className="activity-details-collapsible"
                                                                >
                                                                    {act.isUserPreferenceMatch && (
                                                                        <div className="act-preference-match-banner">
                                                                            <FaStar /> {act.matchBadge || 'Matched to your selected interest'}
                                                                        </div>
                                                                    )}

                                                                    {(() => {
                                                                        const isSightStop = act.category !== 'transit' && act.category !== 'meal' && act.category !== 'stay';
                                                                        const reasonText = act.recommendationReason
                                                                            || act.recommendationMeta?.reason
                                                                            || (act.category === 'meal' ? act.meal?.reason : null)
                                                                            || (act.category === 'stay' ? act.stay?.reason : null);

                                                                        if (!reasonText || act.category === 'transit') return null;
                                                                        return (
                                                                            <div className={`act-recommendation-reason ${isSightStop ? 'sight' : act.category}`}>
                                                                                <span className="reason-badge-tag">Why picked</span>
                                                                                <span className="reason-text">{reasonText}</span>
                                                                            </div>
                                                                        );
                                                                    })()}

                                                                    <p className="act-description">{act.description}</p>

                                                                    {/* Multi-Photo Real Gallery & Meta Grid */}
                                                                    {(() => {
                                                                        const actImages = (act.images && act.images.length > 0)
                                                                            ? act.images
                                                                            : (act.image ? [act.image] : []);
                                                                        const activePhotoIdx = selectedPhotoIndex[act.id] || 0;
                                                                        const currentPhoto = actImages[activePhotoIdx] || act.image || '/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat.jpg';

                                                                        return (
                                                                            <div className="act-visual-meta-grid">
                                                                                {actImages.length > 0 && (
                                                                                    <div className="place-photo-gallery-card">
                                                                                        <div
                                                                                            className="gallery-main-preview"
                                                                                            onClick={() => setLightboxData({
                                                                                                isOpen: true,
                                                                                                images: actImages,
                                                                                                activeIndex: activePhotoIdx,
                                                                                                placeName: act.place,
                                                                                                destination: act.destination,
                                                                                                googleImagesUrl: act.googleImagesUrl || `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(act.place + ' ' + act.destination + ' Uttar Pradesh')}`
                                                                                            })}
                                                                                            title="Click to open Fullscreen High-Res Photo Gallery"
                                                                                        >
                                                                                            <img
                                                                                                src={currentPhoto}
                                                                                                alt={`${act.place} - Real Photo ${activePhotoIdx + 1}`}
                                                                                                onError={(e) => {
                                                                                                    e.target.src = '/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat.jpg';
                                                                                                }}
                                                                                            />
                                                                                            <div className="gallery-badge-overlay">
                                                                                                <span className="gallery-count-badge">📸 {actImages.length} Real Photos</span>
                                                                                                <span className="gallery-expand-hint">Click to enlarge ⛶</span>
                                                                                            </div>
                                                                                            <span className="act-image-caption">
                                                                                                {act.place} • Photo {activePhotoIdx + 1} of {actImages.length}
                                                                                            </span>
                                                                                        </div>

                                                                                        {actImages.length > 1 && (
                                                                                            <div className="place-gallery-thumbs">
                                                                                                {actImages.map((imgSrc, imgIdx) => (
                                                                                                    <button
                                                                                                        key={imgIdx}
                                                                                                        type="button"
                                                                                                        className={`place-thumb-btn ${activePhotoIdx === imgIdx ? 'active' : ''}`}
                                                                                                        onClick={(e) => {
                                                                                                            e.stopPropagation();
                                                                                                            setSelectedPhotoIndex(prev => ({
                                                                                                                ...prev,
                                                                                                                [act.id]: imgIdx
                                                                                                            }));
                                                                                                        }}
                                                                                                        title={`Switch to photo ${imgIdx + 1} of ${act.place}`}
                                                                                                    >
                                                                                                        <img
                                                                                                            src={imgSrc}
                                                                                                            alt={`${act.place} thumbnail ${imgIdx + 1}`}
                                                                                                            onError={(e) => {
                                                                                                                e.target.src = '/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat.jpg';
                                                                                                            }}
                                                                                                        />
                                                                                                    </button>
                                                                                                ))}
                                                                                            </div>
                                                                                        )}
                                                                                    </div>
                                                                                )}

                                                                                <div className="act-meta-details-col">
                                                                                    <div className="meta-pill-item">
                                                                                        <span className="meta-label">⏱️ Duration:</span>
                                                                                        <span className="meta-val">{act.estimatedDuration}</span>
                                                                                    </div>
                                                                                    <div className="meta-pill-item">
                                                                                        <span className="meta-label">📍 Approx. Distance:</span>
                                                                                        <span className="meta-val">{act.distance}</span>
                                                                                    </div>
                                                                                    <div className="meta-pill-item">
                                                                                        <span className="meta-label">🚗 Est. Transit:</span>
                                                                                        <span className="meta-val">{act.travelTime}</span>
                                                                                    </div>
                                                                                    <div className="meta-pill-item">
                                                                                        <span className="meta-label">🪙 Est. Cost:</span>
                                                                                        <span className="meta-val">
                                                                                            {(act.estimatedCost || 0) === 0
                                                                                                ? 'Free (₹0)'
                                                                                                : `₹${(act.estimatedCost || 0).toLocaleString('en-IN')} (for ${summary.travelers})`}
                                                                                        </span>
                                                                                    </div>
                                                                                </div>
                                                                            </div>
                                                                        );
                                                                    })()}

                                                                    {/* Restaurant Lunch Metadata Box */}
                                                                    {act.category === 'meal' && act.meal && (() => {
                                                                        const {
                                                                            isHoursUnverified,
                                                                            isClosed: isClosedAtLunch,
                                                                            hoursDisplay,
                                                                            isPureVegKitchen,
                                                                            shortKitchenLabel: kitchenBadgeText
                                                                        } = getRestaurantDisplayMeta(act.meal);
                                                                        const isTopMeal = dayObj.mealMeta?.recommended?.id === act.meal.id;
                                                                        const mealAlts = [
                                                                            dayObj.mealMeta?.recommended,
                                                                            ...(dayObj.mealMeta?.alternatives || [])
                                                                        ].filter(Boolean).filter((opt) => opt.id !== act.meal.id).slice(0, 2);

                                                                        return (
                                                                            <>
                                                                                <div className="act-structured-highlight meal-box">
                                                                                    <div className="highlight-top-row">
                                                                                        <div className="highlight-badges-group">
                                                                                            <span className="highlight-badge meal">
                                                                                                <FaUtensils /> {(act.meal.foodTags || []).join(' · ') || 'Food Stop'}
                                                                                            </span>
                                                                                            <span className={`kitchen-type-badge ${isPureVegKitchen ? 'pure-veg' : 'mixed'}`}>
                                                                                                {kitchenBadgeText}
                                                                                            </span>
                                                                                            {isTopMeal && (
                                                                                                <span className="top-pick-badge">★ Top Recommendation</span>
                                                                                            )}
                                                                                            {isHoursUnverified && (
                                                                                                <span className="unverified-hours-badge">Hours not verified</span>
                                                                                            )}
                                                                                            {isClosedAtLunch && (
                                                                                                <span className="closed-warn-badge">Closed at planned lunch</span>
                                                                                            )}
                                                                                        </div>
                                                                                        {act.meal.isDemoData && (
                                                                                            <span className="demo-data-badge">Demo Data</span>
                                                                                        )}
                                                                                    </div>
                                                                                    <div className="highlight-meta-row">
                                                                                        <span><strong>Price:</strong> Est. ₹{act.meal.costPerPerson}/person (Est. ₹{act.meal.totalMealCost} total)</span>
                                                                                        <span><strong>Hours:</strong> {hoursDisplay}</span>
                                                                                        {(act.meal.plannedMealSlot || act.timeSlot) && (
                                                                                            <span><strong>Planned Slot:</strong> {act.meal.plannedMealSlot || act.timeSlot}</span>
                                                                                        )}
                                                                                        {act.meal.approxDetourKm != null && (
                                                                                            <span><strong>Approx. Detour:</strong> ~{act.meal.approxDetourKm} km</span>
                                                                                        )}
                                                                                    </div>
                                                                                </div>

                                                                                {mealAlts.length > 0 && (
                                                                                    <div className="card-alternatives-panel meal">
                                                                                        <div className="card-alternatives-header">
                                                                                            <span>🍽️ Ranked Lunch Alternatives (Up to 2)</span>
                                                                                            <button
                                                                                                type="button"
                                                                                                className="alt-view-all-link"
                                                                                                onClick={() => setPickerModal({ type: 'meal', dayNumber: dayObj.day, broadenSearch: false })}
                                                                                            >
                                                                                                Compare all
                                                                                            </button>
                                                                                        </div>
                                                                                        <div className="card-alternatives-list">
                                                                                            {mealAlts.map((alt) => {
                                                                                                const altMeta = getRestaurantDisplayMeta(alt);
                                                                                                const altIsTop = dayObj.mealMeta?.recommended?.id === alt.id;
                                                                                                return (
                                                                                                    <div key={alt.id} className="card-alt-item">
                                                                                                        <div className="card-alt-info">
                                                                                                            <div className="card-alt-title-row">
                                                                                                                <strong>{alt.name}</strong>
                                                                                                                <span className={`kitchen-type-badge ${altMeta.isPureVegKitchen ? 'pure-veg' : 'mixed'}`}>
                                                                                                                    {altMeta.isPureVegKitchen ? 'Pure Veg Kitchen' : 'Veg Options Available'}
                                                                                                                </span>
                                                                                                                {altIsTop && <span className="top-pick-badge">Top Pick</span>}
                                                                                                                {altMeta.isHoursUnverified && <span className="unverified-hours-badge">Hours not verified</span>}
                                                                                                            </div>
                                                                                                            <span className="card-alt-reason">
                                                                                                                {alt.plannedMealSlot ? `Slot ${alt.plannedMealSlot} · ` : ''}{alt.reason}
                                                                                                            </span>
                                                                                                        </div>
                                                                                                        <button
                                                                                                            type="button"
                                                                                                            className="alt-quick-swap-btn"
                                                                                                            onClick={() => handleSelectMeal(dayObj.day, alt)}
                                                                                                        >
                                                                                                            <FaExchangeAlt /> Swap
                                                                                                        </button>
                                                                                                    </div>
                                                                                                );
                                                                                            })}
                                                                                        </div>
                                                                                    </div>
                                                                                )}
                                                                            </>
                                                                        );
                                                                    })()}

                                                                    {/* Hotel Overnight Stay Metadata Box */}
                                                                    {act.category === 'stay' && act.stay && (() => {
                                                                        const isTopStay = dayObj.stayMeta?.recommended?.id === act.stay.id;
                                                                        const stayAlts = [
                                                                            dayObj.stayMeta?.recommended,
                                                                            ...(dayObj.stayMeta?.alternatives || [])
                                                                        ].filter(Boolean).filter((opt) => opt.id !== act.stay.id).slice(0, 2);
                                                                        const matchedStayMeta = (dayObj.stayMeta?.candidates || []).find((h) => h.id === act.stay.id);
                                                                        const routeDist = act.stay.approxRouteDistanceKm ?? matchedStayMeta?.approxRouteDistanceKm;
                                                                        const fromEndDist = act.stay.approxDistanceFromDayEndKm ?? matchedStayMeta?.approxDistanceFromDayEndKm;
                                                                        const toNextDist = act.stay.approxDistanceToNextStartKm ?? matchedStayMeta?.approxDistanceToNextStartKm;

                                                                        return (
                                                                            <>
                                                                                <div className="act-structured-highlight stay-box">
                                                                                    <div className="highlight-top-row">
                                                                                        <div className="highlight-badges-group">
                                                                                            <span className="highlight-badge stay">
                                                                                                <FaHotel /> {act.stay.type || 'Stay'} · Cap. {act.stay.roomCapacity}/room
                                                                                            </span>
                                                                                            {isTopStay && (
                                                                                                <span className="top-pick-badge">★ Top Recommendation</span>
                                                                                            )}
                                                                                            {act.stay.matchesBudgetTier && (
                                                                                                <span className="tier-match-badge">Budget Tier Fit</span>
                                                                                            )}
                                                                                        </div>
                                                                                        {act.stay.isDemoData && (
                                                                                            <span className="demo-data-badge">Demo Data</span>
                                                                                        )}
                                                                                    </div>
                                                                                    <div className="highlight-meta-row">
                                                                                        <span><strong>Rate:</strong> Est. ₹{(act.stay.pricePerNight || act.stay.estimatedPricePerNight || 0).toLocaleString('en-IN')}/room/night</span>
                                                                                        <span><strong>Rooms Needed:</strong> {act.stay.roomsNeeded} room{act.stay.roomsNeeded > 1 ? 's' : ''} (Cap. {act.stay.roomCapacity}/room, for {summary.travelers})</span>
                                                                                        <span><strong>Est. Group Stay Cost:</strong> ₹{(act.stay.totalStayCost || 0).toLocaleString('en-IN')}</span>
                                                                                        {routeDist != null && (
                                                                                            <span>
                                                                                                <strong>Route Link:</strong> ~{routeDist} km
                                                                                                {fromEndDist != null ? ` (~${fromEndDist} km from Day ${dayObj.day} end` : ''}
                                                                                                {fromEndDist != null && dayObj.day < itinerary.length && toNextDist != null ? `, ~${toNextDist} km to Day ${dayObj.day + 1} start)` : fromEndDist != null ? ')' : ''}
                                                                                            </span>
                                                                                        )}
                                                                                    </div>
                                                                                    {act.stay.amenities && act.stay.amenities.length > 0 && (
                                                                                        <div className="stay-amenities-strip">
                                                                                            {act.stay.amenities.map((am, amIdx) => (
                                                                                                <span key={amIdx} className="amenity-tag">✓ {am}</span>
                                                                                            ))}
                                                                                        </div>
                                                                                    )}
                                                                                </div>

                                                                                {stayAlts.length > 0 && (
                                                                                    <div className="card-alternatives-panel stay">
                                                                                        <div className="card-alternatives-header">
                                                                                            <span>🏨 Ranked Stay Alternatives (Up to 2)</span>
                                                                                            <button
                                                                                                type="button"
                                                                                                className="alt-view-all-link"
                                                                                                onClick={() => setPickerModal({ type: 'stay', dayNumber: dayObj.day })}
                                                                                            >
                                                                                                Compare all
                                                                                            </button>
                                                                                        </div>
                                                                                        <div className="card-alternatives-list">
                                                                                            {stayAlts.map((alt) => {
                                                                                                const altIsTop = dayObj.stayMeta?.recommended?.id === alt.id;
                                                                                                return (
                                                                                                    <div key={alt.id} className="card-alt-item">
                                                                                                        <div className="card-alt-info">
                                                                                                            <div className="card-alt-title-row">
                                                                                                                <strong>{alt.name}</strong>
                                                                                                                {altIsTop && <span className="top-pick-badge">Top Pick</span>}
                                                                                                                {alt.matchesBudgetTier && <span className="tier-match-badge">Budget Fit</span>}
                                                                                                            </div>
                                                                                                            <span className="card-alt-reason">{alt.reason}</span>
                                                                                                        </div>
                                                                                                        <button
                                                                                                            type="button"
                                                                                                            className="alt-quick-swap-btn"
                                                                                                            onClick={() => handleSelectStay(dayObj.day, alt)}
                                                                                                        >
                                                                                                            <FaExchangeAlt /> Swap
                                                                                                        </button>
                                                                                                    </div>
                                                                                                );
                                                                                            })}
                                                                                        </div>
                                                                                    </div>
                                                                                )}
                                                                            </>
                                                                        );
                                                                    })()}

                                                                    {/* Sightseeing Ranked Alternatives (Up to 2) */}
                                                                    {act.category !== 'transit' && act.category !== 'meal' && act.category !== 'stay' && (() => {
                                                                        const sightAlts = (act.alternativeStops || []).slice(0, 2);
                                                                        const hasCandidates = sightAlts.length > 0 || (dayObj.attractionMeta?.candidates?.length || 0) > 1;
                                                                        if (sightAlts.length === 0) return null;
                                                                        return (
                                                                            <div className="card-alternatives-panel sight">
                                                                                <div className="card-alternatives-header">
                                                                                    <span>🧭 Alternative Attractions for This Stop (Up to 2)</span>
                                                                                    {hasCandidates && (
                                                                                        <button
                                                                                            type="button"
                                                                                            className="alt-view-all-link"
                                                                                            onClick={() => setPickerModal({ type: 'attraction', dayNumber: dayObj.day, activityId: act.id })}
                                                                                        >
                                                                                            Browse district stops
                                                                                        </button>
                                                                                    )}
                                                                                </div>
                                                                                <div className="card-alternatives-list">
                                                                                    {sightAlts.map((alt) => (
                                                                                        <div key={alt.id} className="card-alt-item">
                                                                                            <div className="card-alt-info">
                                                                                                <div className="card-alt-title-row">
                                                                                                    <strong>{alt.place}</strong>
                                                                                                    <span className="alt-meta-chip">{alt.categoryLabel} · {alt.estimatedDuration}</span>
                                                                                                </div>
                                                                                                <span className="card-alt-reason">{alt.reason}</span>
                                                                                            </div>
                                                                                            <button
                                                                                                type="button"
                                                                                                className="alt-quick-swap-btn"
                                                                                                onClick={() => handleSwapAttraction(dayObj.day, act.id, alt)}
                                                                                            >
                                                                                                <FaExchangeAlt /> Swap
                                                                                            </button>
                                                                                        </div>
                                                                                    ))}
                                                                                </div>
                                                                            </div>
                                                                        );
                                                                    })()}

                                                                    {/* Insider Tip Box */}
                                                                    {act.insiderTip && (
                                                                        <div className="act-insider-tip">
                                                                            <FaLightbulb />
                                                                            <span><strong>Insider Tip:</strong> {act.insiderTip}</span>
                                                                        </div>
                                                                    )}

                                                                    {/* Interactive Action Buttons */}
                                                                    <div className="act-actions-row">
                                                                        <button
                                                                            type="button"
                                                                            className="act-btn map-btn"
                                                                            onClick={() => handleViewOnMap(act.place, dayObj.day)}
                                                                        >
                                                                            <FaMapMarkedAlt /> View on Map
                                                                        </button>
                                                                        <a
                                                                            href={act.meal?.mapsUrl || act.stay?.mapsUrl || act.googleMapsUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(act.place + ', Uttar Pradesh')}`}
                                                                            target="_blank"
                                                                            rel="noopener noreferrer"
                                                                            className="act-btn gmaps-btn"
                                                                            title="View on Google Maps"
                                                                        >
                                                                            <FaGoogle /> View on Maps ↗
                                                                        </a>
                                                                        {act.category === 'meal' ? (
                                                                            <>
                                                                                <button
                                                                                    type="button"
                                                                                    className="act-btn swap-btn"
                                                                                    onClick={() => setPickerModal({ type: 'meal', dayNumber: dayObj.day, broadenSearch: false })}
                                                                                >
                                                                                    <FaExchangeAlt /> Swap Lunch
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    className="act-btn remove-btn"
                                                                                    onClick={() => handleRemoveMeal(dayObj.day)}
                                                                                >
                                                                                    <FaTrashAlt /> Remove Meal
                                                                                </button>
                                                                            </>
                                                                        ) : act.category === 'stay' ? (
                                                                            <>
                                                                                <button
                                                                                    type="button"
                                                                                    className="act-btn swap-btn"
                                                                                    onClick={() => setPickerModal({ type: 'stay', dayNumber: dayObj.day })}
                                                                                >
                                                                                    <FaExchangeAlt /> Swap Hotel
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    className="act-btn remove-btn"
                                                                                    onClick={() => handleRemoveStay(dayObj.day)}
                                                                                >
                                                                                    <FaTrashAlt /> Remove Stay
                                                                                </button>
                                                                            </>
                                                                        ) : (
                                                                            <>
                                                                                {act.category !== 'transit' && ((act.alternativeStops?.length || 0) > 0 || (act.recommendationMeta?.candidates?.length || 0) > 1 || (dayObj.attractionMeta?.candidates?.length || 0) > 1) && (
                                                                                    <button
                                                                                        type="button"
                                                                                        className="act-btn swap-btn"
                                                                                        onClick={() => setPickerModal({ type: 'attraction', dayNumber: dayObj.day, activityId: act.id })}
                                                                                    >
                                                                                        <FaExchangeAlt /> Swap Stop
                                                                                    </button>
                                                                                )}
                                                                                <button
                                                                                    type="button"
                                                                                    className="act-btn ai-btn"
                                                                                    onClick={() => handleAskAiGuide(act.place)}
                                                                                >
                                                                                    <FaRobot /> Ask AI Guide
                                                                                </button>
                                                                            </>
                                                                        )}
                                                                    </div>
                                                                </motion.div>
                                                            )}
                                                        </AnimatePresence>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>

                                    {/* Meal & Overnight Stay Control Notices (shown when unselected / unmatched / district missing) */}
                                    <div className="day-addon-controls-section">
                                        {!dayObj.selectedMeal && (
                                            <div className={`addon-status-strip ${dayObj.mealMeta?.status === 'no_match' && !dayObj.mealRemovedByUser ? 'warning' : 'neutral'}`}>
                                                <div className="addon-status-text">
                                                    <FaUtensils />
                                                    {dayObj.mealMeta?.status === 'no_district_data' ? (
                                                        <span>
                                                            <strong>No local food listings yet:</strong> {dayObj.mealMeta?.noMatchMessage || `Curated restaurant recommendations cover Varanasi, Mirzapur & Sonbhadra in this release (${dayObj.destination} sightseeing remains active).`}
                                                        </span>
                                                    ) : dayObj.mealMeta?.status === 'no_match' && !dayObj.mealRemovedByUser ? (
                                                        <span>
                                                            <FaExclamationTriangle style={{ marginRight: '6px', color: '#E65100' }} />
                                                            {dayObj.mealMeta?.noMatchMessage || `No matching ${summary.foodPreference} lunch option open at planned lunch is listed in ${dayObj.destination}.`}
                                                        </span>
                                                    ) : (
                                                        <span>Lunch stop is not currently included in Day {dayObj.day}.</span>
                                                    )}
                                                </div>
                                                {dayObj.mealMeta?.status !== 'no_district_data' && (
                                                    <button
                                                        type="button"
                                                        className={`addon-action-btn ${dayObj.mealMeta?.status === 'no_match' && !dayObj.mealRemovedByUser ? 'broaden-btn' : ''}`}
                                                        onClick={() =>
                                                            setPickerModal({
                                                                type: 'meal',
                                                                dayNumber: dayObj.day,
                                                                broadenSearch: dayObj.mealMeta?.status === 'no_match' && !dayObj.mealRemovedByUser
                                                            })
                                                        }
                                                    >
                                                        {dayObj.mealMeta?.status === 'no_match' ? (
                                                            <>Broaden Search</>
                                                        ) : (
                                                            <><FaPlus /> Add Lunch Stop</>
                                                        )}
                                                    </button>
                                                )}
                                            </div>
                                        )}

                                        {!dayObj.selectedStay && (
                                            <div className="addon-status-strip neutral">
                                                <div className="addon-status-text">
                                                    <FaHotel />
                                                    {dayObj.stayMeta?.status === 'no_district_data' ? (
                                                        <span>
                                                            <strong>No hotel listings yet:</strong> {dayObj.stayMeta?.noMatchMessage || 'Overnight stay recommendations cover Varanasi, Mirzapur & Sonbhadra in this release.'}
                                                        </span>
                                                    ) : itinerary.length === 1 ? (
                                                        <span>
                                                            Overnight hotel stays are kept off by default for a 1-day trip.
                                                            {dayObj.stayMeta?.recommended ? ` Top option: ${dayObj.stayMeta.recommended.name} (${dayObj.stayMeta.recommended.reason}).` : ''}
                                                        </span>
                                                    ) : dayObj.day === itinerary.length ? (
                                                        <span>
                                                            Final trip day — no overnight hotel added by default.
                                                            {dayObj.stayMeta?.recommended ? ` Top option: ${dayObj.stayMeta.recommended.name} (${dayObj.stayMeta.recommended.reason}).` : ''}
                                                        </span>
                                                    ) : (
                                                        <span>
                                                            Overnight hotel stay removed for Night {dayObj.day}.
                                                            {dayObj.stayMeta?.recommended ? ` Top recommendation: ${dayObj.stayMeta.recommended.name} (${dayObj.stayMeta.recommended.reason}).` : ''}
                                                        </span>
                                                    )}
                                                </div>
                                                {dayObj.stayMeta?.status !== 'no_district_data' && (
                                                    <button
                                                        type="button"
                                                        className="addon-action-btn"
                                                        onClick={() => setPickerModal({ type: 'stay', dayNumber: dayObj.day })}
                                                    >
                                                        <FaPlus /> Add Overnight Stay
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </article>
                            ))}
                        </div>
                    </motion.div>
                )}

                {/* ============================================================ */}
                {/* 4. TAB 2: MAP & ROUTE */}
                {/* ============================================================ */}
                {activeTab === 'map' && (
                    <motion.div
                        key="tab-map"
                        initial={{ opacity: 0, y: 15 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.3 }}
                        className="map-tab-content"
                    >
                        <TripMap
                            tripPlan={tripPlan}
                            initialDayIndex={activeDayIndex}
                            focusedPlace={focusedPlaceOnMap}
                            onResetFocus={() => setFocusedPlaceOnMap(null)}
                        />
                    </motion.div>
                )}

                {/* ============================================================ */}
                {/* 4. TAB 3: AI TRAVEL GUIDE */}
                {/* ============================================================ */}
                {activeTab === 'ai_guide' && (
                    <motion.div
                        key="tab-ai-guide"
                        initial={{ opacity: 0, y: 15 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.3 }}
                        className="ai-guide-tab-content"
                    >
                        <div className="tab-header-box">
                            <h2><FaRobot /> AI Travel Guide Assistant</h2>
                            <p>Instant answers on ghat timings, dress codes, seasonal tips, and hidden gems for {summary.routeCircuitString}</p>
                        </div>

                        {/* Quick Prompts Strip */}
                        <div className="ai-prompts-strip">
                            <span className="prompts-heading">💡 Quick Inquiries:</span>
                            <div className="prompts-list">
                                {aiGuideContext.quickPrompts.map((p, idx) => (
                                    <button
                                        key={idx}
                                        type="button"
                                        className="quick-prompt-btn"
                                        onClick={() => handleSendAiQuery(p)}
                                    >
                                        {p}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Chat Messages Window */}
                        <div className="ai-chat-window">
                            {aiResponses.map((msg, idx) => (
                                <div key={idx} className={`chat-message-bubble ${msg.role}`}>
                                    <div className="bubble-avatar">
                                        {msg.role === 'assistant' ? '🤖' : '👤'}
                                    </div>
                                    <div className="bubble-content">
                                        <div className="bubble-sender">{msg.role === 'assistant' ? 'AI Guide' : 'You'}</div>
                                        <p className="bubble-text">{msg.text}</p>
                                    </div>
                                </div>
                            ))}
                            {isAiLoading && (
                                <div className="chat-message-bubble assistant">
                                    <div className="bubble-avatar">🤖</div>
                                    <div className="bubble-content">
                                        <p className="bubble-text">Consulting travel guide... 🌿</p>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Input Box */}
                        <form
                            className="ai-chat-input-bar"
                            onSubmit={(e) => {
                                e.preventDefault();
                                handleSendAiQuery();
                            }}
                        >
                            <input
                                type="text"
                                placeholder="Ask about temple guidelines, best photo spots, local sweets..."
                                value={aiQuery}
                                onChange={(e) => setAiQuery(e.target.value)}
                                className="ai-text-input"
                            />
                            <button type="submit" className="ai-send-btn">
                                Ask Guide
                            </button>
                        </form>
                    </motion.div>
                )}
            </main>

            {/* ============================================================ */}
            {/* SWAP / SELECT SIGHTSEEING, LUNCH OR HOTEL MODAL */}
            {/* ============================================================ */}
            {pickerModal && (() => {
                const targetDay = itinerary.find((d) => d.day === pickerModal.dayNumber);
                if (!targetDay) return null;

                const isAttraction = pickerModal.type === 'attraction';
                const isMeal = pickerModal.type === 'meal';
                const targetAct = isAttraction
                    ? targetDay.activities.find((a) => a.id === pickerModal.activityId)
                    : null;
                if (isAttraction && !targetAct) return null;

                const stripActPrefix = (id) => String(id || '').replace(/^d\d+_act_\d+_/, '');
                const currentSightBaseId = targetAct ? stripActPrefix(targetAct.id) : null;
                const slotAlts = targetAct ? (targetAct.alternativeStops || []).slice(0, 2) : [];
                const slotAltIds = new Set(slotAlts.map((a) => stripActPrefix(a.id)));
                const allDistrictSights = (targetDay.attractionMeta?.candidates || targetAct?.recommendationMeta?.candidates || [])
                    .filter((c) => {
                        const cid = stripActPrefix(c.id);
                        return cid !== currentSightBaseId && !slotAltIds.has(cid);
                    });

                const matchingMealList = targetDay.mealMeta?.matchingCandidates || [];
                const broadenedMealList = targetDay.mealMeta?.broadenedCandidates || [];
                const allMealList = targetDay.mealMeta?.allDistrictCandidates || [];
                const isBroadened = Boolean(pickerModal.broadenSearch);
                const visibleMeals = isBroadened
                    ? (allMealList.length > 0 ? allMealList : broadenedMealList)
                    : matchingMealList;

                const hotelsList = targetDay.stayMeta?.candidates || [];

                return (
                    <div className="trip-picker-overlay" onClick={() => setPickerModal(null)}>
                        <div className="trip-picker-modal" onClick={(e) => e.stopPropagation()}>
                            <div className="picker-modal-header">
                                <div>
                                    <h3>
                                        {isAttraction
                                            ? `Swap Sightseeing Stop — Day ${targetDay.day} (${targetDay.destination})`
                                            : isMeal
                                                ? `Select Lunch Stop — Day ${targetDay.day} (${targetDay.destination})`
                                                : `Select Overnight Stay — Night ${targetDay.day} (${targetDay.destination})`}
                                    </h3>
                                    <p className="picker-modal-sub">
                                        {isAttraction
                                            ? `Replacing "${targetAct.place}" • Ranked by theme match & approx distance from pickup/previous stop.`
                                            : isMeal
                                                ? `Preference: ${summary.foodPreference || 'Any'} • Budget Tier: ${(summary.budgetTier || 'moderate').toUpperCase()} • Ranked by lunch hours, detour & cost fit.`
                                                : `Budget Tier: ${(summary.budgetTier || 'moderate').toUpperCase()} • Group: ${summary.travelers} traveler(s) • Ranked by route position, room capacity & total price.`}
                                    </p>
                                </div>
                                <button type="button" className="picker-close-btn" onClick={() => setPickerModal(null)} aria-label="Close modal">
                                    <FaTimes />
                                </button>
                            </div>

                            {isMeal && (
                                <div className="picker-filter-bar">
                                    <div className="picker-filter-row">
                                        <label className="picker-toggle-label">
                                            <input
                                                type="checkbox"
                                                checked={isBroadened}
                                                onChange={(e) =>
                                                    setPickerModal((prev) => ({ ...prev, broadenSearch: e.target.checked }))
                                                }
                                            />
                                            <span>Show all food options in {targetDay.destination} ({allMealList.length} total)</span>
                                        </label>
                                        {broadenedMealList.length > 0 && (
                                            <button
                                                type="button"
                                                className={isBroadened ? 'strict-toggle-btn' : 'broaden-search-btn'}
                                                onClick={() =>
                                                    setPickerModal((prev) => ({ ...prev, broadenSearch: !prev.broadenSearch }))
                                                }
                                            >
                                                {isBroadened
                                                    ? 'Show Strict Matches Only'
                                                    : `Broaden Search (${broadenedMealList.length} more)`}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )}

                            <div className="picker-options-list">
                                {isAttraction ? (
                                    <>
                                        {/* Current / Top Slot Pick */}
                                        <div className="picker-section-block">
                                            <div className="picker-section-title">Current Stop</div>
                                            <div className="picker-option-card selected">
                                                <div className="picker-opt-main">
                                                    <div className="picker-opt-title-row">
                                                        <h4>{targetAct.place}</h4>
                                                        <span className="top-pick-badge">Current Pick</span>
                                                        {targetAct.isUserPreferenceMatch && (
                                                            <span className="tier-match-badge">Theme Match</span>
                                                        )}
                                                    </div>
                                                    {(targetAct.recommendationReason || targetAct.recommendationMeta?.reason) && (
                                                        <p className="picker-opt-reason">
                                                            {targetAct.recommendationReason || targetAct.recommendationMeta?.reason}
                                                        </p>
                                                    )}
                                                    <div className="picker-opt-meta">
                                                        <span><strong>Category:</strong> {targetAct.categoryLabel}</span>
                                                        <span><strong>Duration:</strong> {targetAct.estimatedDuration}</span>
                                                        <span><strong>Distance:</strong> {targetAct.distance}</span>
                                                        <span><strong>Est. Cost:</strong> ₹{(targetAct.estimatedCost || 0).toLocaleString('en-IN')}</span>
                                                    </div>
                                                </div>
                                                <div className="picker-opt-actions">
                                                    <button type="button" className="picker-select-btn active" disabled>
                                                        ✓ Selected
                                                    </button>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Recommended Alternatives (Up to 2) */}
                                        {slotAlts.length > 0 && (
                                            <div className="picker-section-block">
                                                <div className="picker-section-title">Recommended Alternatives (Up to 2)</div>
                                                {slotAlts.map((alt, idx) => (
                                                    <div key={alt.id} className="picker-option-card">
                                                        <div className="picker-opt-main">
                                                            <div className="picker-opt-title-row">
                                                                <h4>{alt.place}</h4>
                                                                <span className="alt-pick-badge">Alternative #{idx + 1}</span>
                                                                {alt.candidate?.isUserPreferenceMatch && (
                                                                    <span className="tier-match-badge">Theme Match</span>
                                                                )}
                                                            </div>
                                                            <p className="picker-opt-reason">{alt.reason}</p>
                                                            <div className="picker-opt-meta">
                                                                <span><strong>Category:</strong> {alt.categoryLabel}</span>
                                                                <span><strong>Duration:</strong> {alt.estimatedDuration}</span>
                                                                <span><strong>Approx. Distance:</strong> ~{alt.approxDistanceFromPrevKm ?? 0} km (~{alt.approxTravelMinutes ?? 0} mins)</span>
                                                                <span><strong>Est. Cost:</strong> ₹{(alt.estimatedCost || 0).toLocaleString('en-IN')}</span>
                                                            </div>
                                                        </div>
                                                        <div className="picker-opt-actions">
                                                            <button
                                                                type="button"
                                                                className="picker-select-btn"
                                                                onClick={() => handleSwapAttraction(targetDay.day, targetAct.id, alt)}
                                                            >
                                                                Swap to This
                                                            </button>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}

                                        {/* Other District Attractions */}
                                        {allDistrictSights.length > 0 && (
                                            <div className="picker-section-block">
                                                <div className="picker-section-title">Other {targetDay.destination} Attractions</div>
                                                {allDistrictSights.map((cand) => (
                                                    <div key={cand.id} className={`picker-option-card ${cand.alreadyInDay ? 'in-day-disabled' : ''}`}>
                                                        <div className="picker-opt-main">
                                                            <div className="picker-opt-title-row">
                                                                <h4>{cand.place}</h4>
                                                                {cand.isUserPreferenceMatch && (
                                                                    <span className="tier-match-badge">Theme Match</span>
                                                                )}
                                                                {cand.alreadyInDay && (
                                                                    <span className="trip-info-badge">Already in Day {targetDay.day}</span>
                                                                )}
                                                                {!cand.alreadyInDay && cand.alreadyInTrip && (
                                                                    <span className="trip-info-badge">Scheduled on another day</span>
                                                                )}
                                                            </div>
                                                            <p className="picker-opt-reason">{cand.reason}</p>
                                                            <div className="picker-opt-meta">
                                                                <span><strong>Category:</strong> {cand.categoryLabel}</span>
                                                                <span><strong>Duration:</strong> {cand.estimatedDuration}</span>
                                                                <span><strong>Approx. Distance:</strong> ~{cand.approxDistanceFromPrevKm ?? 0} km (~{cand.approxTravelMinutes ?? 0} mins)</span>
                                                                <span><strong>Est. Cost:</strong> ₹{(cand.estimatedCost || 0).toLocaleString('en-IN')}</span>
                                                            </div>
                                                        </div>
                                                        <div className="picker-opt-actions">
                                                            <button
                                                                type="button"
                                                                className="picker-select-btn"
                                                                disabled={Boolean(cand.alreadyInDay)}
                                                                onClick={() => handleSwapAttraction(targetDay.day, targetAct.id, cand)}
                                                            >
                                                                {cand.alreadyInDay ? `In Day ${targetDay.day}` : 'Swap to This'}
                                                            </button>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </>
                                ) : isMeal ? (
                                    !isBroadened && visibleMeals.length === 0 ? (
                                        <div className="picker-no-match-box">
                                            <FaExclamationTriangle className="no-match-icon" />
                                            <h4>No matching {summary.foodPreference || 'Any'} restaurants open at planned lunch</h4>
                                            <p>
                                                {targetDay.mealMeta?.noMatchMessage
                                                    || `No ${summary.foodPreference} restaurants open at planned lunch are listed in ${targetDay.destination}.`}
                                            </p>
                                            {broadenedMealList.length > 0 && (
                                                <button
                                                    type="button"
                                                    className="broaden-search-btn"
                                                    onClick={() => setPickerModal((prev) => ({ ...prev, broadenSearch: true }))}
                                                >
                                                    Broaden Search / Show all food options ({broadenedMealList.length})
                                                </button>
                                            )}
                                        </div>
                                    ) : (
                                        visibleMeals.map((rest) => {
                                            const isSelected = targetDay.selectedMeal?.id === rest.id;
                                            const isTopRec = targetDay.mealMeta?.recommended?.id === rest.id;
                                            const altIdx = (targetDay.mealMeta?.alternatives || []).findIndex((a) => a.id === rest.id);
                                            const isDietaryMismatch = rest.matchesPreference === false;
                                            const {
                                                isHoursUnverified,
                                                isClosed,
                                                hoursDisplay: hoursText,
                                                isPureVegKitchen,
                                                fullKitchenLabel: kitchenLabel
                                            } = getRestaurantDisplayMeta(rest);

                                            return (
                                                <div key={rest.id} className={`picker-option-card ${isSelected ? 'selected' : ''} ${isClosed ? 'closed-disabled' : ''}`}>
                                                    <div className="picker-opt-main">
                                                        <div className="picker-opt-title-row">
                                                            <h4>{rest.name}</h4>
                                                            <span className={`kitchen-type-badge ${isPureVegKitchen ? 'pure-veg' : 'mixed'}`}>
                                                                {kitchenLabel}
                                                            </span>
                                                            {isTopRec && <span className="top-pick-badge">★ Top Recommendation</span>}
                                                            {altIdx !== -1 && <span className="alt-pick-badge">Alternative #{altIdx + 1}</span>}
                                                            {rest.isDemoData && <span className="demo-data-badge">Demo Data</span>}
                                                            {isHoursUnverified && (
                                                                <span className="unverified-hours-badge">Hours not verified</span>
                                                            )}
                                                            {isClosed && (
                                                                <span className="closed-warn-badge">Closed at planned lunch</span>
                                                            )}
                                                            {isDietaryMismatch && (
                                                                <span className="mismatch-warn-badge">
                                                                    Not {summary.foodPreference} ({(rest.foodTags || []).join(', ') || 'Other'})
                                                                </span>
                                                            )}
                                                        </div>
                                                        {rest.exclusionReason && (
                                                            <p className="picker-exclusion-reason">
                                                                <strong>Why excluded:</strong> {rest.exclusionReason}
                                                            </p>
                                                        )}
                                                        {rest.reason && <p className="picker-opt-reason">{rest.reason}</p>}
                                                        <p className="picker-opt-desc">{rest.specialties}</p>
                                                        <div className="picker-opt-meta">
                                                            <span><strong>Food:</strong> {(rest.foodTags || []).join(', ')}</span>
                                                            <span><strong>Est. Price:</strong> ₹{rest.estimatedCostPerPerson}/person (₹{(rest.estimatedCostPerPerson * summary.travelers).toLocaleString('en-IN')} group)</span>
                                                            <span><strong>Hours:</strong> {hoursText}</span>
                                                            {rest.plannedMealSlot && (
                                                                <span><strong>Calculated Meal Slot:</strong> {rest.plannedMealSlot}</span>
                                                            )}
                                                            <span><strong>Approx. Detour:</strong> ~{rest.approxDetourKm ?? 0} km</span>
                                                        </div>
                                                    </div>
                                                    <div className="picker-opt-actions">
                                                        <a
                                                            href={rest.mapsUrl}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="picker-maps-link"
                                                        >
                                                            <FaGoogle /> View on Maps ↗
                                                        </a>
                                                        <button
                                                            type="button"
                                                            className={`picker-select-btn ${isSelected ? 'active' : ''}`}
                                                            disabled={isClosed}
                                                            title={isClosed ? (rest.exclusionReason || 'Closed during planned lunch window') : undefined}
                                                            onClick={() => handleSelectMeal(targetDay.day, rest)}
                                                        >
                                                            {isClosed ? 'Closed at Lunch Slot' : isSelected ? '✓ Selected' : 'Select Lunch'}
                                                        </button>
                                                    </div>
                                                </div>
                                            );
                                        })
                                    )
                                ) : (
                                    hotelsList.length === 0 ? (
                                        <div className="picker-empty-msg">
                                            <p>{targetDay.stayMeta?.noMatchMessage || `No curated hotel listings available for ${targetDay.destination}.`}</p>
                                        </div>
                                    ) : (
                                        hotelsList.map((hotel) => {
                                            const isSelected = targetDay.selectedStay?.id === hotel.id;
                                            const isTopRec = targetDay.stayMeta?.recommended?.id === hotel.id;
                                            const altIdx = (targetDay.stayMeta?.alternatives || []).findIndex((a) => a.id === hotel.id);

                                            return (
                                                <div key={hotel.id} className={`picker-option-card ${isSelected ? 'selected' : ''}`}>
                                                    <div className="picker-opt-main">
                                                        <div className="picker-opt-title-row">
                                                            <h4>{hotel.name}</h4>
                                                            {isTopRec && <span className="top-pick-badge">★ Top Recommendation</span>}
                                                            {altIdx !== -1 && <span className="alt-pick-badge">Alternative #{altIdx + 1}</span>}
                                                            {hotel.isDemoData && <span className="demo-data-badge">Demo Data</span>}
                                                            {hotel.matchesBudgetTier && (
                                                                <span className="tier-match-badge">Matches Budget Tier</span>
                                                            )}
                                                        </div>
                                                        {hotel.reason && <p className="picker-opt-reason">{hotel.reason}</p>}
                                                        <p className="picker-opt-desc">{hotel.type} · {hotel.area} · {(hotel.amenities || []).join(', ')}</p>
                                                        <div className="picker-opt-meta">
                                                            <span><strong>Est. Rate:</strong> ₹{hotel.estimatedPricePerNight.toLocaleString('en-IN')}/room/night</span>
                                                            <span><strong>Rooms Needed:</strong> {hotel.roomsNeeded} room(s) (Cap. {hotel.roomCapacity}/room)</span>
                                                            <span><strong>Est. Group Stay Cost:</strong> ₹{hotel.estimatedStayCost.toLocaleString('en-IN')}</span>
                                                            <span>
                                                                <strong>Route Position:</strong> ~{hotel.approxRouteDistanceKm} km route link
                                                                {hotel.approxDistanceFromDayEndKm != null ? ` (~${hotel.approxDistanceFromDayEndKm} km from Day ${targetDay.day} end` : ''}
                                                                {hotel.approxDistanceFromDayEndKm != null && targetDay.day < itinerary.length && hotel.approxDistanceToNextStartKm != null ? `, ~${hotel.approxDistanceToNextStartKm} km to Day ${targetDay.day + 1} start)` : hotel.approxDistanceFromDayEndKm != null ? ')' : ''}
                                                            </span>
                                                        </div>
                                                    </div>
                                                    <div className="picker-opt-actions">
                                                        <a
                                                            href={hotel.mapsUrl}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="picker-maps-link"
                                                        >
                                                            <FaGoogle /> View on Maps ↗
                                                        </a>
                                                        <button
                                                            type="button"
                                                            className={`picker-select-btn ${isSelected ? 'active' : ''}`}
                                                            onClick={() => handleSelectStay(targetDay.day, hotel)}
                                                        >
                                                            {isSelected ? '✓ Selected' : 'Select Hotel'}
                                                        </button>
                                                    </div>
                                                </div>
                                            );
                                        })
                                    )
                                )}
                            </div>
                        </div>
                    </div>
                );
            })()}

            {/* ============================================================ */}
            {/* FULLSCREEN REAL PHOTO LIGHTBOX MODAL */}
            {/* ============================================================ */}
            {lightboxData && lightboxData.isOpen && (
                <div className="trip-lightbox-overlay" onClick={() => setLightboxData(null)}>
                    <div className="trip-lightbox-content" onClick={(e) => e.stopPropagation()}>
                        <div className="lightbox-header">
                            <div className="lightbox-title-group">
                                <span className="lightbox-count-badge">
                                    📸 Photo {lightboxData.activeIndex + 1} of {lightboxData.images.length}
                                </span>
                                <h3>{lightboxData.placeName}</h3>
                                <span className="lightbox-dest-name">{lightboxData.destination}</span>
                            </div>
                            <div className="lightbox-header-actions">
                                {lightboxData.googleImagesUrl && (
                                    <a
                                        href={lightboxData.googleImagesUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="lightbox-google-btn"
                                        title={`Search live Google Images for ${lightboxData.placeName}`}
                                    >
                                        <FaGoogle /> Real Google Images ↗
                                    </a>
                                )}
                                <button
                                    type="button"
                                    className="lightbox-close-btn"
                                    onClick={() => setLightboxData(null)}
                                    aria-label="Close Lightbox"
                                >
                                    ✕
                                </button>
                            </div>
                        </div>

                        <div className="lightbox-main-stage">
                            <button
                                type="button"
                                className="lightbox-nav-arrow prev"
                                onClick={() => setLightboxData(prev => ({
                                    ...prev,
                                    activeIndex: (prev.activeIndex - 1 + prev.images.length) % prev.images.length
                                }))}
                                aria-label="Previous photo"
                            >
                                ‹
                            </button>

                            <div className="lightbox-image-wrapper">
                                <img
                                    src={lightboxData.images[lightboxData.activeIndex]}
                                    alt={`${lightboxData.placeName} photo ${lightboxData.activeIndex + 1}`}
                                    onError={(e) => {
                                        e.target.src = '/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat.jpg';
                                    }}
                                />
                            </div>

                            <button
                                type="button"
                                className="lightbox-nav-arrow next"
                                onClick={() => setLightboxData(prev => ({
                                    ...prev,
                                    activeIndex: (prev.activeIndex + 1) % prev.images.length
                                }))}
                                aria-label="Next photo"
                            >
                                ›
                            </button>
                        </div>

                        <div className="lightbox-thumbs-strip">
                            {lightboxData.images.map((thumbUrl, tIdx) => (
                                <button
                                    key={tIdx}
                                    type="button"
                                    className={`lightbox-thumb-item ${lightboxData.activeIndex === tIdx ? 'active' : ''}`}
                                    onClick={() => setLightboxData(prev => ({ ...prev, activeIndex: tIdx }))}
                                    title={`View photo ${tIdx + 1}`}
                                >
                                    <img
                                        src={thumbUrl}
                                        alt={`Thumbnail ${tIdx + 1}`}
                                        onError={(e) => {
                                            e.target.src = '/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat.jpg';
                                        }}
                                    />
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default TripPlan;
