import assert from 'node:assert';
import {
    evaluateRestaurantLunchWindow,
    rankAttractionsForSlot,
    fitDailyAttractions,
    rankRestaurantsForDay,
    rankHotelsForNight
} from '../src/services/recommendationEngine.js';
import {
    evaluateUPDestinations,
    generateTripPlan,
    migrateOrHydrateTripPlan,
    swapDayAttractionInTripPlan,
    updateDayMealInTripPlan,
    updateDayStayInTripPlan
} from '../src/services/scoringService.js';

console.log('=== 5-Factor Route, Food, Hotel & Cost Engine Tests ===');

// 1. Existing city scoring assertions
const r1 = evaluateUPDestinations({
    people: 2,
    groupType: 'couple',
    landscapes: ['waterfalls'],
    budget: 'budget',
    transport: 'cab',
    days: 2,
    pickupLocation: 'Varanasi'
});
assert.strictEqual(r1[0].id, 'mirzapur', `Expected mirzapur top pick, got ${r1[0].id}`);

const r2 = evaluateUPDestinations({
    people: 4,
    groupType: 'family',
    landscapes: ['spiritual', 'ghats_culture'],
    budget: 'moderate',
    transport: 'train',
    days: 3,
    pickupLocation: 'Varanasi'
});
assert.strictEqual(r2[0].id, 'banaras', `Expected banaras top pick, got ${r2[0].id}`);

const r3 = evaluateUPDestinations({
    people: 3,
    groupType: 'friends',
    landscapes: ['forests_fossils', 'adventure'],
    budget: 'budget',
    transport: 'cab',
    days: 2,
    pickupLocation: 'Mirzapur'
});
assert.strictEqual(r3[0].id, 'sonbhadra', `Expected sonbhadra top pick, got ${r3[0].id}`);
console.log('PASS: City scoring tiers verified');

// 2. Determinism + 2-day Waterfalls & Nature trip for 4 friends starting in Varanasi (Pure Veg, Moderate, Cab)
const acceptanceInput = {
    people: 4,
    groupType: 'friends',
    landscapes: ['waterfalls'],
    foodPreference: 'Pure Veg',
    budget: 'moderate',
    transport: 'cab',
    days: 2,
    pickupLocation: 'Varanasi'
};
const friendsWaterfallPlan = generateTripPlan(acceptanceInput);
const deterministicRepeat = generateTripPlan({
    pickup: 'Varanasi',
    tripTheme: ['waterfalls'],
    duration: 2,
    travellerCount: 4,
    foodPreference: 'Pure Veg',
    budgetTier: 'moderate',
    transport: 'cab',
    groupType: 'friends'
});
assert.deepStrictEqual(friendsWaterfallPlan, deterministicRepeat, 'Identical inputs must produce identical deterministic recommendation output');

assert.strictEqual(friendsWaterfallPlan.summary.travelers, 4);
assert.strictEqual(friendsWaterfallPlan.summary.pickupLocation, 'Varanasi');
assert.strictEqual(friendsWaterfallPlan.itinerary.length, 2);

const day1 = friendsWaterfallPlan.itinerary[0];
const day2 = friendsWaterfallPlan.itinerary[1];
assert.ok(day1.selectedMeal, 'Day 1 should auto-select a Pure Veg Kitchen lunch stop in Mirzapur');
assert.ok(day2.selectedMeal, 'Day 2 should auto-select a Pure Veg Kitchen lunch stop in Sonbhadra');
assert.strictEqual(day1.selectedMeal.isPureVegKitchen, true, 'Day 1 Pure Veg selection must be Pure Veg Kitchen');
assert.strictEqual(day2.selectedMeal.isPureVegKitchen, true, 'Day 2 Pure Veg selection must be Pure Veg Kitchen (not Son Valley mixed kitchen)');
assert.notStrictEqual(day2.selectedMeal.id, 'rest_snb_son_valley', 'Son Valley mixed kitchen must not be selected for Pure Veg');

// Confirm default lunch alternatives contain ONLY Pure Veg kitchens and NO closed restaurants
assert.ok(day1.mealMeta.matchingCandidates.length >= 2, 'Mirzapur should have multiple open/unverified Pure Veg Kitchens');
assert.ok(day1.mealMeta.alternatives.length >= 1 && day1.mealMeta.alternatives.length <= 2, 'Should expose up to 2 lunch alternatives');
for (const c of day1.mealMeta.matchingCandidates) {
    assert.strictEqual(c.isPureVegKitchen, true, `Default Pure Veg list must exclude mixed kitchen ${c.name}`);
    assert.strictEqual(c.kitchenType, 'Pure Veg Kitchen');
    assert.notStrictEqual(c.isOpenAtLunch, false, `Closed restaurant ${c.name} must not appear in default matchingCandidates`);
    assert.ok(c.reason && c.plannedMealSlot, 'Every lunch candidate must include reason and per-candidate plannedMealSlot');
}

// Confirm Show all / broadenedCandidates exposes mixed kitchen accurately labeled AND closed restaurant with reason
const mzpMixedInAll = day1.mealMeta.allDistrictCandidates.find((r) => r.id === 'rest_mzp_highway_tandoor');
assert.ok(mzpMixedInAll, 'Mixed kitchen must remain accessible in Show all food options');
assert.strictEqual(mzpMixedInAll.isPureVegKitchen, false);
assert.strictEqual(mzpMixedInAll.kitchenType, 'Veg Options Available');
assert.ok(mzpMixedInAll.foodTags.includes('Veg Options Available') && !mzpMixedInAll.foodTags.includes('Pure Veg'));
assert.ok(mzpMixedInAll.matchesPreference === false && mzpMixedInAll.exclusionReason.includes('Mixed kitchen'));

const mzpClosed = day1.mealMeta.allDistrictCandidates.find((r) => r.id === 'rest_mzp_evening_chaat');
assert.ok(mzpClosed, 'Closed evening restaurant in Mirzapur should appear in Show all list');
assert.strictEqual(mzpClosed.hoursStatus, 'closed');
assert.strictEqual(mzpClosed.isOpenAtLunch, false);
assert.ok(mzpClosed.exclusionReason && mzpClosed.exclusionReason.length > 0, 'Closed restaurant must explain why it is closed for that slot');

const mzpUnverified = day1.mealMeta.allDistrictCandidates.find((r) => r.id === 'rest_mzp_vindhyachal_bhojanalaya');
assert.ok(mzpUnverified, 'Missing hours restaurant should appear in candidates');
assert.strictEqual(mzpUnverified.hoursStatus, 'unverified');
assert.strictEqual(mzpUnverified.hoursLabel, 'Hours not verified');

assert.ok(day1.selectedStay, 'Day 1 of 2-day trip should auto-select an overnight stay');
assert.ok(day1.stayMeta.alternatives.length <= 2 && day1.stayMeta.recommended.reason, 'Stay meta must expose recommended, <=2 alternatives, and reason');
assert.strictEqual(day2.selectedStay, null, 'Final Day 2 should not have overnight stay');

const initialBreakdown = friendsWaterfallPlan.summary.costBreakdown;
assert.strictEqual(initialBreakdown.foodIncluded, true);
assert.strictEqual(initialBreakdown.accommodationIncluded, true);
assert.strictEqual(
    initialBreakdown.transport + initialBreakdown.sightseeing + initialBreakdown.food + initialBreakdown.accommodation,
    initialBreakdown.groupTotal,
    'Cost breakdown components must sum cleanly to groupTotal'
);

// Swap Day 1 lunch from ₹260 (Vindhya Falls View Kitchen) -> ₹180 (Chunar Fort Road Dhaba)
assert.strictEqual(day1.selectedMeal.estimatedCostPerPerson, 260, 'Expected Day 1 initial meal ₹260');
const chunar260to180 = day1.mealMeta.matchingCandidates.find((m) => m.id === 'rest_mzp_chunar_dhaba' && m.estimatedCostPerPerson === 180);
assert.ok(chunar260to180, 'Chunar Fort Road Dhaba (₹180) must be available in strict Pure Veg list');
const afterMealSwap = updateDayMealInTripPlan(friendsWaterfallPlan, 1, chunar260to180);
assert.strictEqual(
    initialBreakdown.food - afterMealSwap.summary.costBreakdown.food,
    320,
    'Swapping ₹260 -> ₹180 for 4 travelers must reduce food subtotal by exact ₹320'
);
assert.strictEqual(afterMealSwap.itinerary[0].selectedMeal.id, 'rest_mzp_chunar_dhaba');
const mealActBefore = friendsWaterfallPlan.itinerary[0].activities.find((a) => a.category === 'meal');
const mealActAfter = afterMealSwap.itinerary[0].activities.find((a) => a.category === 'meal');
assert.notStrictEqual(mealActBefore.timeSlot, mealActAfter.timeSlot, 'Selected meal schedule must recalculate from travel time');
assert.notStrictEqual(
    friendsWaterfallPlan.itinerary[0].activities.filter((a) => a.category === 'waterfalls')[1].startTime,
    afterMealSwap.itinerary[0].activities.filter((a) => a.category === 'waterfalls')[1].startTime,
    'Downstream sightseeing schedule must recalculate after lunch swap'
);

// Remove Day 1 & Day 2 meals to verify Not included flags
const afterDay1MealRemoved = updateDayMealInTripPlan(afterMealSwap, 1, null);
const afterAllMealsRemoved = updateDayMealInTripPlan(afterDay1MealRemoved, 2, null);
assert.strictEqual(afterAllMealsRemoved.summary.costBreakdown.foodIncluded, false, 'When all meals are removed, foodIncluded must be false (Not included)');
assert.strictEqual(afterAllMealsRemoved.summary.costBreakdown.food, 0);

// Remove Day 1 lunch check on Day 1 schedule & sightseeing duration sum
const sightsWithLunch = afterMealSwap.itinerary[0].activities.filter((a) => a.category !== 'transit' && a.category !== 'meal' && a.category !== 'stay');
const sightsWithoutLunch = afterDay1MealRemoved.itinerary[0].activities.filter((a) => a.category !== 'transit' && a.category !== 'meal' && a.category !== 'stay');
assert.notStrictEqual(sightsWithLunch[1].startTime, sightsWithoutLunch[1].startTime, 'Downstream afternoon sightseeing startTime must update when lunch is removed');
assert.ok(afterDay1MealRemoved.itinerary[0].daySummary.totalDistance.includes('Approximate distance'), 'Distance label must explicitly indicate Approximate distance');
assert.strictEqual(afterDay1MealRemoved.itinerary[0].daySummary.totalSightseeingDuration, '5.5 hrs', 'Sightseeing duration sum must equal displayed stops (2.5 hrs + 3 hrs)');
assert.strictEqual(afterDay1MealRemoved.itinerary[0].selectedMeal, null);
assert.ok(!afterDay1MealRemoved.itinerary[0].activities.some((a) => a.category === 'meal'), 'Removed meal must disappear from map/timeline activities');

// Swap Day 1 hotel and verify roomsNeeded * nightly rate updates accommodation cost
const altHotel = day1.stayMeta.candidates.find((h) => h.id !== day1.selectedStay.id);
assert.ok(altHotel, 'Alternative hotel option should exist in Mirzapur');
const expectedNewStayCost = Math.ceil(4 / altHotel.roomCapacity) * altHotel.estimatedPricePerNight;
const afterStaySwap = updateDayStayInTripPlan(afterDay1MealRemoved, 1, altHotel);
assert.strictEqual(afterStaySwap.summary.costBreakdown.accommodation, expectedNewStayCost);
console.log('PASS: 2-day 4-friends acceptance flow, Pure Veg filter, ₹260->₹180 (-₹320) & stay swaps verified');

// 2b. Per-candidate opening hours & 01:26 PM - 02:26 PM regression check
const prevCoordsSample = { lat: 25.0744, lng: 82.5831 }; // Wyndham Falls
const sameLocWindow = evaluateRestaurantLunchWindow(
    {
        id: 'test_open_1130_2200',
        name: 'Test 11:30-10PM Kitchen',
        openingHours: 'Demo Hours: 11:30 AM – 10:00 PM',
        openMinutes: 690,
        closeMinutes: 1320,
        coordinates: prevCoordsSample
    },
    {
        prevStopEndMinutes: 806, // 01:26 PM (with <0.1km -> 0 travelMins => 01:26 PM - 02:26 PM)
        prevStopCoords: prevCoordsSample,
        transportType: 'cab',
        mealDurationMinutes: 60
    }
);
assert.strictEqual(sameLocWindow.plannedMealSlot, '01:26 PM – 02:26 PM');
assert.strictEqual(sameLocWindow.hoursStatus, 'open', 'Restaurant open 11:30 AM – 10:00 PM MUST evaluate open for 01:26 PM – 02:26 PM');
assert.strictEqual(sameLocWindow.isOpenAtLunch, true);

const closesEarlyWindow = evaluateRestaurantLunchWindow(
    {
        id: 'test_early_close',
        name: 'Early Closing Cafe',
        openingHours: 'Demo Hours: 11:30 AM – 02:00 PM',
        openMinutes: 690,
        closeMinutes: 840,
        coordinates: prevCoordsSample
    },
    {
        prevStopEndMinutes: 806,
        prevStopCoords: prevCoordsSample,
        transportType: 'cab',
        mealDurationMinutes: 60
    }
);
assert.strictEqual(closesEarlyWindow.hoursStatus, 'closed', 'Meal ending at 02:26 PM cannot finish before 02:00 PM closing');
assert.strictEqual(closesEarlyWindow.isOpenAtLunch, false);

// Per-candidate travel time difference test from same prevStopEndMinutes (10:50 AM = 650): near opens too early (10:58 AM < 11:30 AM), far arrives open (11:43 AM >= 11:30 AM)
const diffTravelRank = rankRestaurantsForDay({
    cityId: 'mirzapur',
    foodPreference: 'Pure Veg',
    budgetTier: 'moderate',
    prevStopEndMinutes: 650,
    prevStopCoords: { lat: 25.0744, lng: 82.5831 }, // Wyndham Falls: 8m from Vindhya (arrives 10:58 AM < 11:00 AM open!) vs 53m from Chunar (arrives 11:43 AM -> OPEN!)
    nextCoords: { lat: 25.125, lng: 82.874 },
    transportType: 'cab'
});
const vindhyaEarly = diffTravelRank.allDistrictCandidates.find((r) => r.id === 'rest_mzp_vindhya_greens');
const chunarOpen = diffTravelRank.allDistrictCandidates.find((r) => r.id === 'rest_mzp_chunar_dhaba');
assert.strictEqual(vindhyaEarly.hoursStatus, 'closed', 'Restaurant 8 mins away at 10:50 AM arrives at 10:58 AM before 11:00 AM opening');
assert.strictEqual(chunarOpen.hoursStatus, 'open', 'Restaurant 53 mins away arrives at 11:43 AM after 11:00 AM opening');
console.log('PASS: Per-candidate arrival time, 01:26 PM-02:26 PM open check, closing boundary & Hours not verified');

// 2c. Sightseeing stop ranking, curfew fitting, swap recalculation & single-variable sensitivity tests
const d1Sights = day1.activities.filter((a) => a.category !== 'transit' && a.category !== 'meal' && a.category !== 'stay');
for (const sight of d1Sights) {
    assert.ok(sight.recommendationReason && sight.recommendationReason.length > 0, 'Sightseeing activity must carry recommendationReason');
    assert.ok(Array.isArray(sight.alternativeStops) && sight.alternativeStops.length >= 1 && sight.alternativeStops.length <= 2, 'Sightseeing stop must carry up to 2 alternatives');
}
const swapTargetSight = d1Sights[1];
const swapReplacement = swapTargetSight.alternativeStops[0];
const afterAttractionSwap = swapDayAttractionInTripPlan(friendsWaterfallPlan, 1, swapTargetSight.id, swapReplacement);
const swappedDay1Places = afterAttractionSwap.itinerary[0].activities.filter((a) => a.category !== 'transit' && a.category !== 'meal' && a.category !== 'stay').map((a) => a.place);
assert.ok(swappedDay1Places.includes(swapReplacement.place), 'Swapped attraction must appear in itinerary');
assert.notStrictEqual(afterAttractionSwap.itinerary[0].selectedStay.reason, friendsWaterfallPlan.itinerary[0].selectedStay.reason, 'Stay recommendation reason/route distances should update when Day 1 final attraction swaps');

// Pickup coordinate shift inside Varanasi flips nearest heritage recommendation
const nearSarnath = rankAttractionsForSlot({
    cityId: 'banaras',
    landscapes: ['heritage'],
    pickupCoordinates: { lat: 25.3811, lng: 83.0214 }
});
const nearRamnagar = rankAttractionsForSlot({
    cityId: 'banaras',
    landscapes: ['heritage'],
    pickupCoordinates: { lat: 25.2678, lng: 83.0264 }
});
assert.strictEqual(nearSarnath.recommended.id, 'b_sarnath');
assert.strictEqual(nearRamnagar.recommended.id, 'b_ramnagar');

// Changing ONLY pickup, ONLY foodPreference, ONLY budget changes the relevant recommendations
const baseSen = { people: 4, groupType: 'friends', landscapes: ['waterfalls'], foodPreference: 'Pure Veg', budget: 'budget', transport: 'cab', days: 2, pickupLocation: 'Varanasi' };
const planBase = generateTripPlan(baseSen);
const planOnlyPickup = generateTripPlan({ ...baseSen, pickupLocation: 'Sonbhadra' });
const planOnlyFoodNonVeg = generateTripPlan({ ...baseSen, foodPreference: 'Non-Veg' });
const planOnlyBudgetLux = generateTripPlan({ ...baseSen, budget: 'luxury' });

assert.notStrictEqual(planBase.itinerary[0].destinationId, planOnlyPickup.itinerary[0].destinationId, 'Changing ONLY pickup must change starting district/itinerary');
assert.notStrictEqual(planBase.itinerary[0].selectedMeal.id, planOnlyFoodNonVeg.itinerary[0].selectedMeal.id, 'Changing ONLY foodPreference must change lunch recommendation');
assert.notStrictEqual(planBase.itinerary[0].selectedStay.id, planOnlyBudgetLux.itinerary[0].selectedStay.id, 'Changing ONLY budget must change overnight stay recommendation');
assert.notStrictEqual(planBase.itinerary[0].selectedMeal.id, planOnlyBudgetLux.itinerary[0].selectedMeal.id, 'Changing ONLY budget must change Mirzapur Pure Veg lunch tier recommendation');

// Verify daily time curfew check (<= 07:30 PM = 1170 mins)
for (const hub of ['Varanasi', 'Mirzapur', 'Sonbhadra']) {
    const plan = generateTripPlan({ people: 4, landscapes: ['waterfalls', 'spiritual'], budget: 'moderate', transport: 'cab', days: 3, pickupLocation: hub });
    for (const day of plan.itinerary) {
        for (const act of day.activities) {
            if (act.category === 'stay' || !act.endTime || act.endTime === 'Next Morning') continue;
            const m = act.endTime.match(/(\d+):(\d+)\s*(AM|PM)/);
            if (!m) continue;
            let h = parseInt(m[1], 10);
            if (m[3] === 'PM' && h !== 12) h += 12;
            if (m[3] === 'AM' && h === 12) h = 0;
            const endMins = h * 60 + parseInt(m[2], 10);
            assert.ok(endMins <= 1170, `${act.place} (${hub}) ended at ${act.endTime} past 07:30 PM curfew`);
        }
    }
}
console.log('PASS: Determinism, attraction swaps, curfew fit & pickup/food/budget sensitivity verified');

// 3. Edit pickup to Sonbhadra keeps route starting in Sonbhadra without duplicate stops
const sonbhadraOriginPlan = generateTripPlan({
    people: 4,
    groupType: 'friends',
    landscapes: ['waterfalls'],
    foodPreference: 'Pure Veg',
    budget: 'moderate',
    transport: 'cab',
    days: 2,
    pickupLocation: 'Sonbhadra'
});
assert.strictEqual(sonbhadraOriginPlan.itinerary[0].destinationId, 'sonbhadra', 'Switching pickup to Sonbhadra must start Day 1 in Sonbhadra');
assert.strictEqual(sonbhadraOriginPlan.summary.travelers, 4);
assert.strictEqual(sonbhadraOriginPlan.summary.foodPreference, 'Pure Veg');
assert.strictEqual(sonbhadraOriginPlan.summary.budgetTier, 'moderate');

// 4. 1-Day Solo trip: stays OFF by default (accommodationIncluded === false) & food cost is 1 * costPerPerson
const soloOneDay = generateTripPlan({
    people: 1,
    groupType: 'single',
    landscapes: ['spiritual'],
    foodPreference: 'Any',
    budget: 'budget',
    transport: 'train',
    days: 1,
    pickupLocation: 'Varanasi'
});
assert.strictEqual(soloOneDay.itinerary.length, 1);
assert.strictEqual(soloOneDay.itinerary[0].selectedStay, null, '1-day trip must keep overnight stay off by default');
assert.strictEqual(soloOneDay.summary.costBreakdown.accommodation, 0);
assert.strictEqual(soloOneDay.summary.costBreakdown.accommodationIncluded, false, '1-day default must distinguish Not included stay');
assert.strictEqual(soloOneDay.summary.costBreakdown.food, soloOneDay.itinerary[0].selectedMeal.estimatedCostPerPerson);
console.log('PASS: 1-day solo trip excludes stay by default (Not included) and uses single-traveler food cost');

// 5. Unmatched Food Preference (Jain in Mirzapur) shows no_match + broadened fallback candidates
const unmatchedFoodPlan = generateTripPlan({
    people: 2,
    groupType: 'couple',
    landscapes: ['waterfalls'],
    foodPreference: 'Jain',
    budget: 'moderate',
    transport: 'cab',
    days: 2,
    pickupLocation: 'Mirzapur'
});
assert.strictEqual(unmatchedFoodPlan.itinerary[0].mealMeta.status, 'no_match');
assert.strictEqual(unmatchedFoodPlan.itinerary[0].selectedMeal, null);
assert.ok(unmatchedFoodPlan.itinerary[0].mealMeta.noMatchMessage && unmatchedFoodPlan.itinerary[0].mealMeta.allDistrictCandidates.length >= 3, 'Fallback district food options and clear message must be exposed');
console.log('PASS: Unmatched food preference (Jain in Mirzapur) preserves fallback choices');

// 6. District without listing data (Lucknow) handles food & stay gracefully without crashing
const noListingDistrict = generateTripPlan({
    people: 2,
    groupType: 'couple',
    landscapes: ['heritage'],
    foodPreference: 'Pure Veg',
    budget: 'moderate',
    transport: 'cab',
    days: 1,
    pickupLocation: 'Lucknow'
});
assert.strictEqual(noListingDistrict.itinerary[0].destinationId, 'lucknow');
assert.strictEqual(noListingDistrict.itinerary[0].mealMeta.status, 'no_district_data');
assert.strictEqual(noListingDistrict.itinerary[0].stayMeta.status, 'no_district_data');
console.log('PASS: District without listing data handles missing datasets gracefully');

// 7. Older saved trip hydration adds safe defaults without crashing
const legacySavedTrip = {
    id: 'tripplan_legacy_123',
    summary: {
        durationDays: 1,
        budget: 'budget',
        transport: 'cab',
        pickupLocation: 'Varanasi',
        routeCircuitString: 'Banaras',
        interestLabels: ['Spiritual'],
        estimatedTotalCost: { formatted: '₹500 – ₹700' }
    },
    itinerary: [
        {
            day: 1,
            destination: 'Banaras (Varanasi)',
            destinationId: 'banaras',
            title: 'Legacy Varanasi Day 1',
            theme: 'Spiritual',
            activities: [
                {
                    id: 'legacy_b1',
                    place: 'Dashashwamedh Ghat',
                    category: 'spiritual',
                    categoryLabel: 'Spiritual',
                    icon: '🙏',
                    estimatedDuration: '1.5 hrs',
                    estimatedCost: 200,
                    coordinates: { lat: 25.3076, lng: 83.0104 }
                }
            ],
            daySummary: { totalDistance: '10 km', totalTravelTime: '30 mins', estimatedDayCost: 200 }
        }
    ]
};
const hydratedLegacy = migrateOrHydrateTripPlan(legacySavedTrip);
assert.strictEqual(hydratedLegacy.summary.foodPreference, 'Any');
assert.strictEqual(hydratedLegacy.summary.travelers, 2);
assert.ok(hydratedLegacy.summary.costBreakdown, 'Migrated legacy trip must include costBreakdown');
assert.strictEqual(hydratedLegacy.itinerary[0].daySummary.totalSightseeingDuration, '1.5 hrs');
console.log('PASS: Legacy trip migration provides safe defaults cleanly');

// 8. Global deduplication across 3-day multi-hub routes
for (const hub of ['Prayagraj', 'Lucknow', 'Mathura', 'Ayodhya', 'Mirzapur']) {
    const plan = generateTripPlan({
        people: 2,
        groupType: 'couple',
        landscapes: ['heritage', 'spiritual'],
        budget: 'moderate',
        transport: 'cab',
        days: 3,
        pickupLocation: hub
    });
    const seen = new Set();
    for (const day of plan.itinerary) {
        for (const act of day.activities) {
            if (act.category === 'transit' || act.category === 'meal' || act.category === 'stay') continue;
            const norm = act.place.toLowerCase().trim();
            assert.ok(!seen.has(norm), `Duplicate sight "${act.place}" detected for hub ${hub}`);
            seen.add(norm);
        }
    }
}
console.log('PASS: Multi-hub itinerary deduplication checks');

