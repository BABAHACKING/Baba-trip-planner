// scoringService.js - Multi-Factor Recommendation & Storage Orchestrator for Eastern UP
import {
    FOOD_PREFERENCE_OPTIONS,
    PICKUP_HUB_COORDS,
    UP_CITIES,
    INTEREST_OPTIONS,
    BUDGET_OPTIONS,
    TRANSPORT_OPTIONS,
    getGoogleImagesUrl,
    getGoogleMapsPlaceUrl,
    normalizeFoodPreference,
    normalizeBudgetTier,
    normalizeTransport,
    normalizeTripInputs,
    getCuratedActivitiesForCity,
    evaluateUPDestinations,
    rankAttractionsForSlot,
    fitDailyAttractions,
    parseRestaurantOpeningShifts,
    evaluateRestaurantLunchWindow,
    rankRestaurantsForDay,
    rankHotelsForNight,
    recalculateTripPlan,
    applyDefaultMealsAndStays,
    generateTripPlan as engineGenerateTripPlan,
    swapDayAttractionInTripPlan as engineSwapDayAttractionInTripPlan,
    updateDayMealInTripPlan as engineUpdateDayMealInTripPlan,
    updateDayStayInTripPlan as engineUpdateDayStayInTripPlan,
    migrateOrHydrateTripPlan
} from './recommendationEngine.js';

export {
    FOOD_PREFERENCE_OPTIONS,
    PICKUP_HUB_COORDS,
    UP_CITIES,
    INTEREST_OPTIONS,
    BUDGET_OPTIONS,
    TRANSPORT_OPTIONS,
    getGoogleImagesUrl,
    getGoogleMapsPlaceUrl,
    normalizeFoodPreference,
    normalizeBudgetTier,
    normalizeTransport,
    normalizeTripInputs,
    getCuratedActivitiesForCity,
    evaluateUPDestinations,
    rankAttractionsForSlot,
    fitDailyAttractions,
    parseRestaurantOpeningShifts,
    evaluateRestaurantLunchWindow,
    rankRestaurantsForDay,
    rankHotelsForNight,
    recalculateTripPlan,
    applyDefaultMealsAndStays,
    migrateOrHydrateTripPlan
};

/**
 * Master Trip Plan Generator: constructs the deterministic Trip Plan Object
 * and mirrors it safely to localStorage when running in a browser context.
 */
export const generateTripPlan = (formData, customRanked = null) => {
    const enrichedPlan = engineGenerateTripPlan(formData, customRanked);

    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem('india_tourist_active_trip_plan', JSON.stringify(enrichedPlan));
        }
    } catch (e) {
        console.error('Error storing trip plan:', e);
    }

    return enrichedPlan;
};

export const persistTripPlan = (plan) => {
    try {
        if (typeof localStorage !== 'undefined' && plan) {
            localStorage.setItem('india_tourist_active_trip_plan', JSON.stringify(plan));
            const activeProf = getStoredUserProfile();
            if (activeProf) {
                const updatedProf = { ...activeProf, tripPlan: plan };
                localStorage.setItem('india_tourist_active_profile', JSON.stringify(updatedProf));
                const history = getStoredProfileHistory();
                if (Array.isArray(history) && history.some((h) => h.id === activeProf.id)) {
                    const nextHist = history.map((h) => (h.id === activeProf.id ? updatedProf : h));
                    localStorage.setItem('india_tourist_profile_history', JSON.stringify(nextHist));
                }
            }
        }
    } catch (e) {
        console.error('Error persisting trip plan:', e);
    }
    return plan;
};

export const swapDayAttractionInTripPlan = (currentPlan, dayNumber, currentActivityId, replacementAttraction) => {
    const recalculated = engineSwapDayAttractionInTripPlan(currentPlan, dayNumber, currentActivityId, replacementAttraction);
    return persistTripPlan(recalculated);
};

export const updateDayMealInTripPlan = (currentPlan, dayNumber, restaurantOrNull) => {
    const recalculated = engineUpdateDayMealInTripPlan(currentPlan, dayNumber, restaurantOrNull);
    return persistTripPlan(recalculated);
};

export const updateDayStayInTripPlan = (currentPlan, dayNumber, hotelOrNull) => {
    const recalculated = engineUpdateDayStayInTripPlan(currentPlan, dayNumber, hotelOrNull);
    return persistTripPlan(recalculated);
};

export const getStoredTripPlan = () => {
    try {
        if (typeof localStorage !== 'undefined') {
            const item = localStorage.getItem('india_tourist_active_trip_plan');
            if (item) return JSON.parse(item);
        }
    } catch (e) {
        console.error(e);
    }
    return null;
};

/**
 * Enhanced buildAndSaveUserProfile: also triggers and attaches the central TripPlan.
 */
export const buildAndSaveUserProfile = (formData) => {
    const tripPlan = generateTripPlan(formData);
    const rankedDestinations = evaluateUPDestinations(formData);
    const startCityId = tripPlan.itinerary[0]?.destinationId;
    const topDestination = rankedDestinations.find((c) => c.id === startCityId) || rankedDestinations[0];

    const normalizedForm = {
        ...formData,
        people: tripPlan.summary.travelers,
        groupType: tripPlan.summary.groupType,
        foodPreference: tripPlan.summary.foodPreference
    };

    const profile = {
        id: 'up_trip_' + Date.now(),
        createdAt: new Date().toISOString(),
        formData: normalizedForm,
        topDestination,
        rankedDestinations,
        tripPlan,
        recommendationSummary: {
            primaryCity: topDestination.name,
            score: topDestination.scores.final,
            tagline: topDestination.tagline,
            highlights: topDestination.highlights,
            route: tripPlan.summary.routeCircuitString
        }
    };

    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem('india_tourist_active_profile', JSON.stringify(profile));
            const history = getStoredProfileHistory();
            const updated = [profile, ...history.filter((p) => p.id !== profile.id)].slice(0, 10);
            localStorage.setItem('india_tourist_profile_history', JSON.stringify(updated));
        }
    } catch (e) {
        console.error('Error saving profile:', e);
    }

    return profile;
};

export const getStoredUserProfile = () => {
    try {
        if (typeof localStorage !== 'undefined') {
            const item = localStorage.getItem('india_tourist_active_profile');
            if (item) return JSON.parse(item);
        }
    } catch (e) {
        console.error(e);
    }
    return null;
};

export const getStoredProfileHistory = () => {
    try {
        if (typeof localStorage !== 'undefined') {
            const item = localStorage.getItem('india_tourist_profile_history');
            if (item) return JSON.parse(item);
        }
    } catch (e) {
        console.error(e);
    }
    return [];
};

/**
 * Backward-compatible helper for legacy callers.
 */
export const generateComprehensiveItinerary = (primaryCity, allRanked, totalDays = 3, userInterests = []) => {
    const plan = generateTripPlan({
        days: totalDays,
        landscapes: userInterests,
        budget: 'moderate',
        transport: 'cab',
        people: 2
    });

    return plan.itinerary.map((d) => {
        const morningAct = d.activities[0];
        const afternoonAct = d.activities[1] || d.activities[0];
        const eveningAct = d.activities[2] || d.activities[1] || d.activities[0];

        return {
            day: d.day,
            city: d.destination,
            cityId: d.destinationId,
            title: d.title,
            theme: d.theme,
            morning: {
                time: morningAct?.timeSlot || '08:30 AM – 11:30 AM',
                activity: morningAct?.activity || 'Morning Sightseeing Exploration',
                description: morningAct?.description || 'Explore scenic heritage and sacred landmarks.',
                sightHighlight: morningAct?.place || 'Historical Heritage Landmark'
            },
            afternoon: {
                time: afternoonAct?.timeSlot || '12:00 PM – 04:00 PM',
                activity: afternoonAct?.activity || 'Afternoon Attraction Visit',
                description: afternoonAct?.description || 'Visit iconic regional waterfalls, forts and temples.',
                sightHighlight: afternoonAct?.place || 'Natural Wonder & Scenic Vista'
            },
            evening: {
                time: eveningAct?.timeSlot || '05:00 PM – 07:30 PM',
                activity: eveningAct?.activity || 'Sunset & Cultural Experience',
                description: eveningAct?.description || 'Enjoy evening sunset viewpoints and spiritual river ceremonies.',
                sightHighlight: eveningAct?.place || 'Riverfront Sunset & Culture'
            },
            transit: {
                route: d.daySummary.totalDistance,
                distance: d.daySummary.totalTravelTime
            },
            circuitHighlight: `${d.destination.split(' ')[0]} Top Tourist Attractions`,
            packingTip: 'Slip-on footwear for temples & comfortable shoes for walking.'
        };
    });
};
