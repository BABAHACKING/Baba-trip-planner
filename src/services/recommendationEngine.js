// Pure, deterministic recommendation engine for Eastern Uttar Pradesh (no React/DOM/localStorage dependencies)
import localDatasets from '../data/localDatasets.js';

const restaurantsCatalog = localDatasets.restaurants || [];
const hotelsCatalog = localDatasets.hotels || [];

export const FOOD_PREFERENCE_OPTIONS = ['Any', 'Pure Veg', 'Jain', 'Non-Veg'];

export const PICKUP_HUB_COORDS = {
    banaras: { lat: 25.3289, lng: 82.9866, name: 'Varanasi (Pickup Hub)' },
    mirzapur: { lat: 25.1460, lng: 82.5690, name: 'Mirzapur (Pickup Hub)' },
    sonbhadra: { lat: 24.6860, lng: 83.0640, name: 'Sonbhadra (Robertsganj Pickup)' },
    allahabad: { lat: 25.4358, lng: 81.8463, name: 'Prayagraj (Pickup Hub)' },
    lucknow: { lat: 26.8467, lng: 80.9462, name: 'Lucknow (Pickup Hub)' },
    ayodhya: { lat: 26.7922, lng: 82.1998, name: 'Ayodhya (Pickup Hub)' },
    mathura: { lat: 27.4924, lng: 77.6737, name: 'Mathura (Pickup Hub)' }
};

export const getGoogleImagesUrl = (placeName, cityName = 'Uttar Pradesh') => {
    const query = `${placeName} ${cityName} tourist attraction real photos`;
    return `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(query)}`;
};

export const getGoogleMapsPlaceUrl = (placeName, cityName = 'Uttar Pradesh') => {
    const query = `${placeName}, ${cityName}, Uttar Pradesh`;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
};

export function normalizeFoodPreference(rawPref) {
    const val = String(rawPref || 'Any').trim().toLowerCase();
    if (val === 'pure veg' || val === 'pure_veg' || val === 'veg' || val === 'vegetarian') return 'Pure Veg';
    if (val === 'jain') return 'Jain';
    if (val === 'non-veg' || val === 'non_veg' || val === 'nonveg') return 'Non-Veg';
    return 'Any';
}

export function normalizeBudgetTier(rawBudget) {
    const val = String(rawBudget || 'moderate').trim().toLowerCase();
    if (val === 'budget' || val === 'economy' || val === 'budget-friendly') return 'budget';
    if (val === 'luxury' || val === 'premium') return 'luxury';
    return 'moderate';
}

export function normalizeTransport(rawTransport) {
    const val = String(rawTransport || 'cab').trim().toLowerCase();
    if (val === 'train' || val === 'rail') return 'train';
    if (val === 'bus' || val === 'public') return 'bus';
    return 'cab';
}

function normalizeLandscapes(rawLandscapes) {
    if (Array.isArray(rawLandscapes) && rawLandscapes.length > 0) {
        return rawLandscapes.map((item) => String(item).trim().toLowerCase()).filter(Boolean);
    }
    if (typeof rawLandscapes === 'string' && rawLandscapes.trim()) {
        const key = rawLandscapes.trim().toLowerCase();
        if (key === 'all') return ['waterfalls', 'spiritual', 'heritage', 'forests_fossils', 'adventure', 'ghats_culture'];
        if (key === 'forts') return ['heritage'];
        if (key === 'spiritual') return ['spiritual', 'ghats_culture'];
        return [key];
    }
    return ['spiritual'];
}

export function inferCityIdFromLocation(loc) {
    const str = String(loc || '').toLowerCase().trim();
    if (str.includes('mathura') || str.includes('vrindavan')) return 'mathura';
    if (str.includes('ayodhya') || str.includes('faizabad')) return 'ayodhya';
    if (str.includes('lucknow')) return 'lucknow';
    if (str.includes('mirzapur') || str.includes('vindhyachal') || str.includes('chunar')) return 'mirzapur';
    if (str.includes('sonbhadra') || str.includes('sonebhadra') || str.includes('robertsganj')) return 'sonbhadra';
    if (str.includes('allahabad') || str.includes('prayagraj') || str.includes('sangam')) return 'allahabad';
    if (str.includes('varanasi') || str.includes('banaras') || str.includes('kashi') || str.includes('vns')) return 'banaras';
    return 'banaras';
}

export function normalizeTripInputs(rawInput = {}) {
    const people = Math.max(1, Math.min(20, Number(rawInput.people ?? rawInput.travellerCount ?? rawInput.travelerCount) || 2));
    let groupType = rawInput.groupType || (people === 1 ? 'single' : people === 2 ? 'couple' : 'friends');
    if (people === 1) groupType = 'single';
    else if (people >= 3 && (groupType === 'single' || groupType === 'couple')) groupType = 'friends';

    const days = Math.max(1, Math.min(14, Number(rawInput.days ?? rawInput.duration) || 3));
    const landscapes = normalizeLandscapes(rawInput.landscapes ?? rawInput.tripTheme);
    const foodPreference = normalizeFoodPreference(rawInput.foodPreference || 'Any');
    const budget = normalizeBudgetTier(rawInput.budgetTier ?? rawInput.budget ?? 'moderate');
    const transport = normalizeTransport(rawInput.transport || 'cab');
    const pickupLocation = String(rawInput.pickupLocation ?? rawInput.pickup ?? 'Varanasi').trim() || 'Varanasi';
    const startCityId = inferCityIdFromLocation(rawInput.focusCity || pickupLocation);
    const pickupCoordinates = rawInput.pickupCoordinates || PICKUP_HUB_COORDS[startCityId] || PICKUP_HUB_COORDS.banaras;

    return {
        ...rawInput,
        people,
        travellerCount: people,
        groupType,
        days,
        duration: days,
        landscapes,
        tripTheme: landscapes,
        foodPreference,
        budget,
        budgetTier: budget,
        transport,
        pickupLocation,
        pickup: pickupLocation,
        pickupCoordinates,
        startCityId
    };
}

export function haversineKm(a, b) {
    if (!a || !b || typeof a.lat !== 'number' || typeof a.lng !== 'number' || typeof b.lat !== 'number' || typeof b.lng !== 'number') {
        return 0;
    }
    const toRad = (deg) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const lat1 = toRad(a.lat);
    const lat2 = toRad(b.lat);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatApproxDistance(km) {
    const num = Number(km) || 0;
    if (num < 0.1) return '~0.1 km (Approximate distance)';
    return `~${num.toFixed(1)} km (Approximate distance)`;
}

export function parseDurationMinutes(durationStr) {
    if (!durationStr || typeof durationStr !== 'string') return 90;
    const cleaned = durationStr.toLowerCase().trim();
    if (cleaned.includes('overnight')) return 0;

    const hrMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*(?:–|-|to)?\s*(\d+(?:\.\d+)?)?\s*(?:hr|hour)/);
    if (hrMatch) {
        const first = parseFloat(hrMatch[1]);
        const second = hrMatch[2] ? parseFloat(hrMatch[2]) : first;
        return Math.round(((first + second) / 2) * 60);
    }

    const minMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*(?:–|-|to)?\s*(\d+(?:\.\d+)?)?\s*min/);
    if (minMatch) {
        const first = parseFloat(minMatch[1]);
        const second = minMatch[2] ? parseFloat(minMatch[2]) : first;
        return Math.round((first + second) / 2);
    }

    return 90;
}

export function formatDurationLabel(totalMinutes) {
    const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
    if (mins === 0) return '0 mins';
    if (mins < 60) return `${mins} mins`;
    const hours = mins / 60;
    const rounded = Number.isInteger(hours) ? String(hours) : hours.toFixed(1).replace(/\.0$/, '');
    return `${rounded} ${Number(rounded) === 1 ? 'hr' : 'hrs'}`;
}

export function formatClockTime(totalMinutes) {
    const clamped = Math.max(0, Math.round(totalMinutes));
    const dayMins = clamped % (24 * 60);
    const h24 = Math.floor(dayMins / 60);
    const m = dayMins % 60;
    const period = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    const paddedMin = String(m).padStart(2, '0');
    return `${String(h12).padStart(2, '0')}:${paddedMin} ${period}`;
}

export function estimateSegmentTravelMinutes(approxKm, transportType = 'cab') {
    const km = Number(approxKm) || 0;
    if (km < 0.15) return 0;
    let speedKmh = 34;
    if (transportType === 'train') speedKmh = 52;
    else if (transportType === 'bus') speedKmh = 26;
    else if (km > 35) speedKmh = 46;
    return Math.max(8, Math.round((km / speedKmh) * 60));
}

function parseClockTokenToMinutes(clockStr) {
    if (!clockStr || typeof clockStr !== 'string') return null;
    const m = clockStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (!m) return null;
    let h = parseInt(m[1], 10);
    const mins = parseInt(m[2], 10);
    const period = m[3].toUpperCase();
    if (period === 'PM' && h !== 12) h += 12;
    if (period === 'AM' && h === 12) h = 0;
    return h * 60 + mins;
}

export function parseRestaurantOpeningShifts(rest) {
    if (!rest || rest.openMinutes === null || rest.openMinutes === undefined || rest.closeMinutes === null || rest.closeMinutes === undefined) {
        return null;
    }
    const shifts = [];
    if (typeof rest.openingHours === 'string') {
        const regex = /(\d{1,2}:\d{2}\s*(?:AM|PM))\s*(?:–|-|to)\s*(\d{1,2}:\d{2}\s*(?:AM|PM))/gi;
        let match;
        while ((match = regex.exec(rest.openingHours)) !== null) {
            const openMins = parseClockTokenToMinutes(match[1]);
            const closeMins = parseClockTokenToMinutes(match[2]);
            if (openMins != null && closeMins != null) {
                shifts.push({ openMinutes: openMins, closeMinutes: closeMins });
            }
        }
    }
    if (shifts.length > 0) return shifts;
    return [{ openMinutes: Number(rest.openMinutes), closeMinutes: Number(rest.closeMinutes) }];
}

export function evaluateRestaurantLunchWindow(
    rest,
    {
        prevStopEndMinutes = null,
        prevStopCoords = null,
        transportType = 'cab',
        mealDurationMinutes = 60,
        plannedLunchMinutes = null
    } = {}
) {
    const distFromPrev = prevStopCoords && rest?.coordinates ? haversineKm(prevStopCoords, rest.coordinates) : 0;
    const approxDistanceFromPrevKm = Number(distFromPrev.toFixed(1));
    const approxTravelMinutes = estimateSegmentTravelMinutes(approxDistanceFromPrevKm, transportType);

    const expectedArrivalMinutes = prevStopEndMinutes != null
        ? Math.round(prevStopEndMinutes + approxTravelMinutes)
        : Math.round(plannedLunchMinutes ?? 780);
    const expectedEndMinutes = expectedArrivalMinutes + Math.max(15, Number(mealDurationMinutes) || 60);
    const expectedArrivalTime = formatClockTime(expectedArrivalMinutes);
    const expectedEndTime = formatClockTime(expectedEndMinutes);
    const plannedMealSlot = `${expectedArrivalTime} – ${expectedEndTime}`;

    const shifts = parseRestaurantOpeningShifts(rest);
    if (!shifts) {
        return {
            approxDistanceFromPrevKm,
            approxTravelMinutes,
            expectedArrivalMinutes,
            expectedEndMinutes,
            expectedArrivalTime,
            expectedEndTime,
            plannedMealSlot,
            isOpenAtLunch: null,
            hoursStatus: 'unverified',
            hoursLabel: 'Hours not verified',
            hoursExplanation: 'Hours not verified',
            hoursExclusionReason: null
        };
    }

    const matchingShift = shifts.find(
        (s) => expectedArrivalMinutes >= s.openMinutes && expectedEndMinutes <= s.closeMinutes
    );

    const hoursLabel = rest.openingHours || `${formatClockTime(shifts[0].openMinutes)} – ${formatClockTime(shifts[0].closeMinutes)}`;

    if (matchingShift) {
        return {
            approxDistanceFromPrevKm,
            approxTravelMinutes,
            expectedArrivalMinutes,
            expectedEndMinutes,
            expectedArrivalTime,
            expectedEndTime,
            plannedMealSlot,
            isOpenAtLunch: true,
            hoursStatus: 'open',
            hoursLabel,
            hoursExplanation: `Open (${formatClockTime(matchingShift.openMinutes)} – ${formatClockTime(matchingShift.closeMinutes)}) for ${plannedMealSlot}`,
            hoursExclusionReason: null
        };
    }

    // Build accurate explanation for why restaurant is closed at [expectedArrivalMinutes, expectedEndMinutes]
    const nextOpeningShift = shifts.find((s) => expectedArrivalMinutes < s.openMinutes);
    const overlappingEarlyShift = shifts.find(
        (s) => expectedArrivalMinutes >= s.openMinutes && expectedEndMinutes > s.closeMinutes
    );
    const lastShift = shifts[shifts.length - 1];

    let hoursExclusionReason;
    if (overlappingEarlyShift) {
        hoursExclusionReason = `Closes at ${formatClockTime(overlappingEarlyShift.closeMinutes)} before planned meal ends at ${expectedEndTime} (${plannedMealSlot})`;
    } else if (nextOpeningShift) {
        hoursExclusionReason = `Closed at ${plannedMealSlot} (opens at ${formatClockTime(nextOpeningShift.openMinutes)}; arrival ${expectedArrivalTime})`;
    } else {
        hoursExclusionReason = `Closed at ${plannedMealSlot} (closed at ${formatClockTime(lastShift.closeMinutes)}; arrival ${expectedArrivalTime})`;
    }

    return {
        approxDistanceFromPrevKm,
        approxTravelMinutes,
        expectedArrivalMinutes,
        expectedEndMinutes,
        expectedArrivalTime,
        expectedEndTime,
        plannedMealSlot,
        isOpenAtLunch: false,
        hoursStatus: 'closed',
        hoursLabel,
        hoursExplanation: hoursExclusionReason,
        hoursExclusionReason
    };
}

export function isRestaurantOpenAt(rest, targetMinutes = 780) {
    const shifts = parseRestaurantOpeningShifts(rest);
    if (!shifts) return null;
    return shifts.some((s) => targetMinutes >= s.openMinutes && (targetMinutes + 30) <= s.closeMinutes);
}

export function getRestaurantsForDistrict(cityId) {
    const key = String(cityId || '').toLowerCase().trim();
    return restaurantsCatalog.filter((r) => r.district === key);
}

export function getHotelsForDistrict(cityId) {
    const key = String(cityId || '').toLowerCase().trim();
    return hotelsCatalog.filter((h) => h.district === key);
}

// Target 4 Cities of Eastern UP for Destination Evaluation
export const UP_CITIES = [
    {
        id: 'banaras',
        name: 'Banaras (Varanasi)',
        tagline: 'Eternal Ghats, Sacred Temples & Classical Heritage',
        image: '/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat.jpg',
        images: [
            '/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat.jpg',
            '/varansi/shri kasi vishwanath/Shri Kashi Vishwanath Temple.jpg',
            '/varansi/Assi Ghat Varanasi/Assi Ghat Varanasi.jpg',
            '/varansi/Dhamek Stupa Sarnath, (Varanasi)/Dhamek Stupa Sarnath, (Varanasi).jpg'
        ],
        googleImagesUrl: getGoogleImagesUrl('Varanasi Ghats and Temples', 'Banaras'),
        description: 'One of the oldest living cities in the world, famed for Kashi Vishwanath, Dashashwamedh Ganga Aarti, Sarnath, and vibrant Banarasi cuisine.',
        affinities: {
            spiritual: 98,
            heritage: 95,
            ghats_culture: 98,
            culinary: 92,
            waterfalls: 20,
            forests_fossils: 25,
            adventure: 35
        },
        budgetFit: { budget: 85, moderate: 96, luxury: 96 },
        idealDaysRange: [2, 4],
        transportFit: { cab: 95, train: 98, bus: 90 },
        highlights: [
            'Dashashwamedh Ghat Evening Ganga Aarti',
            'Kashi Vishwanath Jyotirlinga Darshan',
            'Sunrise Boat Cruise from Assi to Manikarnika',
            'Sarnath Buddhist Stupas & Museum',
            'Banarasi Silk Weaving & Street Food Trail'
        ],
        activities: [
            {
                id: 'b_aarti',
                title: 'Dashashwamedh Ghat Grand Evening Ganga Aarti',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🙏',
                bestTime: 'Evening (6:00 PM – 7:30 PM)',
                duration: '1.5 Hours',
                description: 'Witness high priests chanting Vedic hymns with multi-tiered brass oil lamps, synchronized chimes, and floating diyas reflecting on the sacred Ganges.',
                insiderTip: 'Book a wooden rowboat 30 minutes in advance for an unobstructed view from the river.',
                image: '/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat.jpg',
                images: ['/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat.jpg', '/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat1.jpg', '/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat2.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Dashashwamedh Ghat Ganga Aarti', 'Varanasi'),
                tags: ['Ganga Aarti', 'Spiritual', 'Sacred Chants']
            },
            {
                id: 'b_vishwanath',
                title: 'Kashi Vishwanath Corridor & Golden Temple Darshan',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🕉️',
                bestTime: 'Early Morning (5:00 AM – 7:30 AM)',
                duration: '2 Hours',
                description: 'Visit the revered Jyotirlinga shrine of Lord Shiva through the grand marble corridor connecting directly to the holy river.',
                insiderTip: 'Early morning Mangala Aarti passes offer peaceful access before crowds arrive.',
                image: '/varansi/shri kasi vishwanath/Shri Kashi Vishwanath Temple.jpg',
                images: ['/varansi/shri kasi vishwanath/Shri Kashi Vishwanath Temple.jpg', '/varansi/shri kasi vishwanath/Shri Kashi Vishwanath Temple1.jpg', '/varansi/shri kasi vishwanath/Shri Kashi Vishwanath Temple2.jpg', '/varansi/Shri Kashi Vishwanath Ji Temple, BHU Campus (Varanasi)/Shri Kashi Vishwanath Ji Temple, BHU Campus (Varanasi).jpg'],
                googleImagesUrl: getGoogleImagesUrl('Kashi Vishwanath Temple Corridor', 'Varanasi'),
                tags: ['Jyotirlinga', 'Temple', 'Sacred Corridor']
            },
            {
                id: 'b_sunrise_boat',
                title: 'Sunrise Rowboat Cruise: Assi to Manikarnika Ghat',
                category: 'ghats_culture',
                categoryLabel: 'Ghats & Culture',
                icon: '🚣',
                bestTime: 'Dawn (5:30 AM – 7:00 AM)',
                duration: '1.5 Hours',
                description: 'Glide past 84 historic ghats as morning rays illuminate heritage palaces, listening to morning chants and temple bells.',
                insiderTip: 'Watch Subah-e-Banaras classical music & yoga at Assi Ghat before boarding.',
                image: '/varansi/Assi Ghat Varanasi/Assi Ghat Varanasi.jpg',
                images: ['/varansi/Assi Ghat Varanasi/Assi Ghat Varanasi.jpg', '/varansi/Assi Ghat Varanasi/Assi Ghat Varanasi1.jpg', '/varansi/Manikarnika Ghat/Manikarnika Ghat.jpg', '/varansi/Manikarnika Ghat/Manikarnika Ghat1.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Assi Ghat Sunrise Boat Cruise', 'Varanasi'),
                tags: ['Sunrise Boat', 'Ghats', 'Photography']
            },
            {
                id: 'b_sarnath',
                title: 'Sarnath Buddhist Stupas & Ashoka Pillar Museum',
                category: 'heritage',
                categoryLabel: 'Heritage & History',
                icon: '🏛️',
                bestTime: 'Afternoon (2:00 PM – 5:00 PM)',
                duration: '2.5 Hours',
                description: 'Explore Dhamek Stupa where Lord Buddha delivered his first sermon, and view the original 4-lion Ashoka Capital in the archaeological museum.',
                insiderTip: 'The museum is closed on Fridays; hire a certified ASI guide for historical storytelling.',
                image: '/varansi/Dhamek Stupa Sarnath, (Varanasi)/Dhamek Stupa Sarnath, (Varanasi).jpg',
                images: ['/varansi/Dhamek Stupa Sarnath, (Varanasi)/Dhamek Stupa Sarnath, (Varanasi).jpg', '/varansi/Dhamek Stupa Sarnath, (Varanasi)/2.jpg', '/varansi/Dhamek Stupa Sarnath, (Varanasi)/25.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Sarnath Dhamek Stupa Ashoka Pillar', 'Varanasi'),
                tags: ['UNESCO Heritage', 'Buddhism', 'Ashoka Pillar']
            },
            {
                id: 'b_food_trail',
                title: 'Chowk & Vishwanath Gali Street Food & Silk Trail',
                category: 'ghats_culture',
                categoryLabel: 'Street Food & Culture',
                icon: '🍲',
                bestTime: 'Morning or Evening',
                duration: '2 Hours',
                description: 'Taste authentic Banarasi Malaiyo (winter foam sweet), piping hot Kachori-Jalebi at Ram Bhandar, Blue Lassi, and traditional Banarasi Paan.',
                insiderTip: 'Visit Thatheri Bazaar to watch traditional master weavers make Banarasi Zari brocades.',
                image: '/varansi/Assi Ghat Varanasi/Assi Ghat Varanasi2.jpg',
                images: ['/varansi/Assi Ghat Varanasi/Assi Ghat Varanasi2.jpg', '/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat.jpg', '/varansi/Manikarnika Ghat/Manikarnika Ghat.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Banarasi Silk Weaving Street Food Chowk', 'Varanasi'),
                tags: ['Banarasi Paan', 'Kachori', 'Blue Lassi', 'Silk Weaving']
            },
            {
                id: 'b_ramnagar',
                title: 'Ramnagar Fort & Royal Vintage Car Museum',
                category: 'heritage',
                categoryLabel: 'Heritage & Forts',
                icon: '🏰',
                bestTime: 'Afternoon (3:00 PM – 5:00 PM)',
                duration: '1.5 Hours',
                description: '18th-century sandstone fortress on eastern bank of Ganga, housing ancestral royal armor, antique clocks, and palanquins of the Kashi Naresh.',
                insiderTip: 'Try the famous chilled Lassi right outside the fort gate after your tour.',
                image: '/varansi/Ramnagar Fort/Ramnagar Fort.jpg',
                images: ['/varansi/Ramnagar Fort/Ramnagar Fort.jpg', '/varansi/Ramnagar Fort/Ramnagar Fort1.jpg', '/varansi/Ramnagar Fort/Ramnagar Fort10.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Ramnagar Fort Royal Palace', 'Varanasi'),
                tags: ['Fortress', 'Royal Museum', 'Mughal Architecture']
            }
        ]
    },
    {
        id: 'allahabad',
        name: 'Allahabad (Prayagraj)',
        tagline: 'Sacred Triveni Sangam, Grand Forts & Cultural Legacy',
        image: '/allahabad/triveni-sangam/triveni-sangam-1.jpg',
        images: ['/allahabad/triveni-sangam/triveni-sangam-1.jpg', '/allahabad/allahabad-fort/allahabad-fort-1.jpg', '/allahabad/anand-bhawan/anand-bhawan-1.jpg', '/allahabad/khusro-bagh/khusro-bagh-1.jpg'],
        googleImagesUrl: getGoogleImagesUrl('Triveni Sangam Allahabad Fort', 'Prayagraj'),
        description: 'The holiest confluence of Ganga, Yamuna and invisible Saraswati, steeped in Mughal and colonial history, literary culture, and monumental parks.',
        affinities: { spiritual: 95, heritage: 90, ghats_culture: 92, culinary: 85, waterfalls: 15, forests_fossils: 20, adventure: 30 },
        budgetFit: { budget: 88, moderate: 94, luxury: 82 },
        idealDaysRange: [1, 3],
        transportFit: { cab: 94, train: 98, bus: 88 },
        highlights: [
            'Triveni Sangam Holy Dip & Boat Ride',
            'Historic Allahabad Fort & Akshayavat Tree',
            'Anand Bhawan & Planetarium',
            'Khusro Bagh Mughal Mausoleums',
            'Bade Hanuman Ji (Lelet Hanuman Temple)'
        ],
        activities: [
            {
                id: 'a_sangam',
                title: 'Triveni Sangam Confluence Boat Ride & Holy Snan',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🙏',
                bestTime: 'Morning (6:30 AM – 9:00 AM)',
                duration: '2 Hours',
                description: 'Take a boat to the exact meeting point where the greenish waters of Yamuna merge with the pale waters of Ganga and mystical Saraswati.',
                insiderTip: 'Migratory Siberian seagulls flock here between October and March—carry bird grain for stunning photos.',
                image: '/allahabad/triveni-sangam/triveni-sangam-1.jpg',
                images: ['/allahabad/triveni-sangam/triveni-sangam-1.jpg', '/allahabad/triveni-sangam/triveni-sangam-2.jpg', '/allahabad/triveni-sangam/triveni-sangam-3.jpg', '/allahabad/triveni-sangam/triveni-sangam-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Triveni Sangam Ghats Boat Ride', 'Prayagraj'),
                tags: ['Sangam', 'Holy Dip', 'Boat Cruise', 'Seagulls']
            },
            {
                id: 'a_fort',
                title: 'Allahabad Fort & Underground Patalpuri Temple',
                category: 'heritage',
                categoryLabel: 'Heritage & Forts',
                icon: '🏰',
                bestTime: 'Morning (9:00 AM – 11:30 AM)',
                duration: '1.5 Hours',
                description: 'Grand 1583 AD fortress built by Emperor Akbar overlooking Sangam, sheltering the immortal banyan tree (Akshayavat) and Patalpuri underground shrine.',
                insiderTip: 'Entry to Akshayavat is managed by the army; keep a government ID handy.',
                image: '/allahabad/allahabad-fort/allahabad-fort-1.jpg',
                images: ['/allahabad/allahabad-fort/allahabad-fort-1.jpg', '/allahabad/allahabad-fort/allahabad-fort-2.jpg', '/allahabad/allahabad-fort/allahabad-fort-3.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Allahabad Akbar Fort Akshayavat', 'Prayagraj'),
                tags: ['Akbar Fort', 'Akshayavat', 'Ancient Banyan']
            },
            {
                id: 'a_anand_bhawan',
                title: 'Anand Bhawan & Swaraj Bhawan Historical Tour',
                category: 'heritage',
                categoryLabel: 'Heritage & History',
                icon: '🏛️',
                bestTime: 'Afternoon (1:30 PM – 4:30 PM)',
                duration: '2 Hours',
                description: 'Ancestral mansion of the Nehru-Gandhi family, showcasing historic rooms preserved as they were during India’s Freedom Movement and the Jawahar Planetarium.',
                insiderTip: 'Buy tickets for the 30-minute sky show at the planetarium on the same premises.',
                image: '/allahabad/anand-bhawan/anand-bhawan-1.jpg',
                images: ['/allahabad/anand-bhawan/anand-bhawan-1.jpg', '/allahabad/anand-bhawan/anand-bhawan-2.jpg', '/allahabad/anand-bhawan/anand-bhawan-3.jpg', '/allahabad/anand-bhawan/anand-bhawan-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Anand Bhawan Planetarium', 'Prayagraj'),
                tags: ['Freedom Movement', 'Colonial Mansion', 'Planetarium']
            },
            {
                id: 'a_hanuman',
                title: 'Bade Hanuman Ji (Reclining Hanuman) Darshan',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🕉️',
                bestTime: 'Morning or Evening',
                duration: '1 Hour',
                description: 'Unique underground shrine housing a massive 20-foot subterranean reclining idol of Lord Hanuman, submerged by sacred Ganga waters during floods.',
                insiderTip: 'Tuesdays and Saturdays have special vermilion (Sindoor) pujas.',
                image: '/allahabad/bade-hanuman/bade-hanuman-1.jpg',
                images: ['/allahabad/bade-hanuman/bade-hanuman-1.jpg', '/allahabad/bade-hanuman/bade-hanuman-2.jpg', '/allahabad/bade-hanuman/bade-hanuman-3.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Letey Hanuman Ji Bade Mandir', 'Prayagraj'),
                tags: ['Reclining Hanuman', 'Rare Temple', 'Spiritual Energy']
            },
            {
                id: 'a_khusro',
                title: 'Khusro Bagh Mughal Fresco Garden & Tombs',
                category: 'heritage',
                categoryLabel: 'Heritage & Architecture',
                icon: '🌿',
                bestTime: 'Late Afternoon (3:30 PM – 5:30 PM)',
                duration: '1.5 Hours',
                description: 'Walled quadrilateral Mughal garden with elaborate sandstone mausoleums of Prince Khusrau, showcasing exquisite Persian calligraphy and stone jaalis.',
                insiderTip: 'The surrounding guava orchards are world-famous for the sweet Allahabad Surkha pink guavas.',
                image: '/allahabad/khusro-bagh/khusro-bagh-1.jpg',
                images: ['/allahabad/khusro-bagh/khusro-bagh-1.jpg', '/allahabad/khusro-bagh/khusro-bagh-2.jpg', '/allahabad/khusro-bagh/khusro-bagh-3.jpg', '/allahabad/khusro-bagh/khusro-bagh-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Khusro Bagh Mughal Tombs', 'Prayagraj'),
                tags: ['Mughal Tombs', 'Persian Art', 'Orchards']
            },
            {
                id: 'a_food',
                title: 'Civil Lines & Loknath Street Culinary Trail',
                category: 'ghats_culture',
                categoryLabel: 'Street Food & Culture',
                icon: '🍲',
                bestTime: 'Evening (6:00 PM – 8:30 PM)',
                duration: '1.5 Hours',
                description: 'Savor famous Hari Ram & Sons spicy samosas, Dehati ke Rasgulle, Netram rich kachori-thali, and creamy Rabri Kulfi in Loknath chowk.',
                insiderTip: 'Loknath lane is best explored on foot or battery e-rickshaw.',
                image: '/allahabad/civil-lines/civil-lines-1.jpg',
                images: ['/allahabad/civil-lines/civil-lines-1.jpg', '/allahabad/civil-lines/civil-lines-2.jpg', '/allahabad/civil-lines/civil-lines-3.jpg', '/allahabad/civil-lines/civil-lines-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Netram Kachori Loknath Food', 'Prayagraj'),
                tags: ['Dehati Rasgulla', 'Netram Kachori', 'Street Food']
            }
        ]
    },
    {
        id: 'mirzapur',
        name: 'Mirzapur',
        tagline: 'Cascading Waterfalls, Vindhyavasini Shaktipeeth & Hills',
        image: '/mirzapur/wyndham-falls/wyndham-falls-1.jpg',
        images: ['/mirzapur/wyndham-falls/wyndham-falls-1.jpg', '/mirzapur/vindhyavasini/vindhyavasini-1.jpg', '/mirzapur/chunar-fort/chunar-fort-2.jpg', '/mirzapur/tanda-falls/tanda-falls-1.jpg', '/mirzapur/ashtabhuja/ashtabhuja-1.jpg', '/mirzapur/lakhaniya-dari/lakhaniya-dari-1.jpg'],
        googleImagesUrl: getGoogleImagesUrl('Wyndham Falls Chunar Fort Vindhyachal', 'Mirzapur'),
        description: 'Nestled on the banks of Ganga and Vindhya hills, famous for magnificent waterfalls, Maa Vindhyavasini shrine, and the historic Chunar Fort.',
        affinities: { waterfalls: 96, spiritual: 90, nature: 92, hills_caves: 88, heritage: 80, ghats_culture: 75, adventure: 75, forests_fossils: 60, culinary: 75 },
        budgetFit: { budget: 96, moderate: 86, luxury: 65 },
        idealDaysRange: [1, 2],
        transportFit: { cab: 96, train: 90, bus: 85 },
        highlights: [
            'Maa Vindhyavasini Devi & Ashtabhuja Mandir',
            'Wyndham Falls & Sirsi Dam Waterfalls',
            'Historic Chunar Fort on Ganga Cliff',
            'Tanda Falls & Scenic Vindhya Hilltop Views',
            'Famous Mirzapur Brass & Carpet Crafts'
        ],
        activities: [
            {
                id: 'm_wyndham',
                title: 'Wyndham Falls Trek & Natural Cascades',
                category: 'waterfalls',
                categoryLabel: 'Waterfalls & Scenic Nature',
                icon: '🌊',
                bestTime: 'Morning (8:30 AM – 11:30 AM)',
                duration: '2.5 Hours',
                description: 'Picturesque natural tiered waterfall nestled in rocky Vindhya crags, with natural stepping pools, forest trails, and scenic picnic viewpoints.',
                insiderTip: 'Wear sports shoes with good grip on wet rocks; carry drinking water.',
                image: '/mirzapur/wyndham-falls/wyndham-falls-1.jpg',
                images: ['/mirzapur/wyndham-falls/wyndham-falls-1.jpg', '/mirzapur/wyndham-falls/wyndham-falls-2.jpg', '/mirzapur/wyndham-falls/wyndham-falls-3.jpg', '/mirzapur/wyndham-falls/wyndham-falls-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Wyndham Falls Mirzapur Waterfalls', 'Mirzapur'),
                tags: ['Waterfall Hike', 'Scenic Gorge', 'Nature Photography']
            },
            {
                id: 'm_sirsi',
                title: 'Lakhaniya Dari & Sirsi Waterfalls Gorge Trail',
                category: 'waterfalls',
                categoryLabel: 'Waterfalls & Scenic Nature',
                icon: '🌊',
                bestTime: 'Afternoon (1:00 PM – 3:30 PM)',
                duration: '2 Hours',
                description: 'Magnificent valley gorge waterfalls surrounded by forested green hills where cascading mountain streams create foaming natural pools and scenic trails.',
                insiderTip: 'Local forest guides are available near Ahraura to assist along the boulders.',
                image: '/mirzapur/lakhaniya-dari/lakhaniya-dari-1.jpg',
                images: ['/mirzapur/lakhaniya-dari/lakhaniya-dari-1.jpg', '/mirzapur/lakhaniya-dari/lakhaniya-dari-2.jpg', '/mirzapur/lakhaniya-dari/lakhaniya-dari-3.jpg', '/mirzapur/lakhaniya-dari/lakhaniya-dari-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Lakhaniya Dari Falls Mirzapur', 'Mirzapur'),
                tags: ['Reservoir', 'Waterfall Cascade', 'Green Hills']
            },
            {
                id: 'm_vindhyachal',
                title: 'Maa Vindhyavasini Shaktipeeth & Trikona Parikrama',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🙏',
                bestTime: 'Early Morning (6:00 AM – 9:00 AM)',
                duration: '3 Hours',
                description: 'Sacred 51 Shaktipeeth pilgrimage completing the holy triangle: Maa Vindhyavasini (Goddess of Wealth), Maa Kali Khoh (Cave temple), and Ashtabhuja Devi (Hill shrine).',
                insiderTip: 'The newly built Vindhya Corridor offers smooth darshan and ropeway access to Ashtabhuja hill.',
                image: '/mirzapur/vindhyavasini/vindhyavasini-1.jpg',
                images: ['/mirzapur/vindhyavasini/vindhyavasini-1.jpg', '/mirzapur/vindhyavasini/vindhyavasini-2.jpg', '/mirzapur/ashtabhuja/ashtabhuja-1.jpg', '/mirzapur/kali-khoh/kali-khoh-1.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Maa Vindhyavasini Temple Ashtabhuja', 'Vindhyachal Mirzapur'),
                tags: ['Shaktipeeth', 'Cave Shrine', 'Ropeway View']
            },
            {
                id: 'm_chunar',
                title: 'Chunar Fort Overlooking the Ganga Cliff',
                category: 'heritage',
                categoryLabel: 'Heritage & Ancient Forts',
                icon: '🏰',
                bestTime: 'Afternoon (3:00 PM – 5:30 PM)',
                duration: '2 Hours',
                description: 'Imposing 56 BC hilltop stronghold fought over by Sher Shah Suri, Humayun, and Warren Hastings, featuring the Sonwa Mandap, sun-dial, and 180° river views.',
                insiderTip: 'Sunset view from the fort ramparts over the bending Ganga river is unforgettable.',
                image: '/mirzapur/chunar-fort/chunar-fort-2.jpg',
                images: ['/mirzapur/chunar-fort/chunar-fort-2.jpg', '/mirzapur/chunar-fort/chunar-fort-1.jpg', '/mirzapur/chunar-fort/chunar-fort-3.jpg', '/mirzapur/chunar-fort/chunar-fort-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Chunar Fort Ganga View', 'Mirzapur'),
                tags: ['Ancient Fort', 'Sher Shah Suri', 'Ganga Panorama']
            },
            {
                id: 'm_tanda',
                title: 'Tanda Falls & Vindhya Forest Trail',
                category: 'adventure',
                categoryLabel: 'Adventure & Nature Treks',
                icon: '🧗',
                bestTime: 'Morning (9:00 AM – 12:00 PM)',
                duration: '2 Hours',
                description: 'Tranquil waterfall with rocky natural steps surrounded by scrub forests, ideal for quiet bird watching and peaceful forest walks.',
                insiderTip: 'Post-monsoon to early spring (Aug–Feb) has the highest water flow and lush green surroundings.',
                image: '/mirzapur/tanda-falls/tanda-falls-1.jpg',
                images: ['/mirzapur/tanda-falls/tanda-falls-1.jpg', '/mirzapur/tanda-falls/tanda-falls-2.jpg', '/mirzapur/tanda-falls/tanda-falls-3.jpg', '/mirzapur/tanda-falls/tanda-falls-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Tanda Falls Mirzapur', 'Mirzapur'),
                tags: ['Forest Trail', 'Bird Watching', 'Natural Stepping Waterfall']
            },
            {
                id: 'm_crafts',
                title: 'Pakka Ghat, Ghanta Ghar & Mirzapur Crafts Tour',
                category: 'ghats_culture',
                categoryLabel: 'Culture & Heritage',
                icon: '🧶',
                bestTime: 'Late Afternoon',
                duration: '2 Hours',
                description: 'Stroll along the historic sandstone Pakka Ghat on the Ganga, view the 1891 Victorian Ghanta Ghar, and visit traditional hand-knotted Persian wool carpet and brass artisan looms.',
                insiderTip: 'Pakka Ghat evening aarti and sweet pedas near the riverfront are a must-try.',
                image: '/mirzapur/pakka-ghat/pakka-ghat-2.jpg',
                images: ['/mirzapur/pakka-ghat/pakka-ghat-2.jpg', '/mirzapur/pakka-ghat/pakka-ghat-1.jpg', '/mirzapur/ghanta-ghar/ghanta-ghar-1.jpg', '/mirzapur/lal-bhairav/lal-bhairav-2.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Mirzapur Pakka Ghat Ghanta Ghar Brass', 'Mirzapur'),
                tags: ['Pakka Ghat', 'Ghanta Ghar', 'Handloom Carpets', 'Brass Artisans']
            }
        ]
    },
    {
        id: 'sonbhadra',
        name: 'Sonbhadra',
        tagline: 'Fossil Parks, Prehistoric Cave Art, Forests & Giant Dams',
        image: '/sonebhadra/fossils-park/fossils-park-1.jpg',
        images: ['/sonebhadra/fossils-park/fossils-park-1.jpg', '/sonebhadra/vijaygarh-fort/IMG_1265626b-80b9-4a5e-8379-1d9a15f4ccf3.webp', '/sonebhadra/mukkha-fall/IMG_0aa06ed5-3131-44c8-81f4-ba6428603d3f.png', '/sonebhadra/rihand-dam/IMG_0408a34d-d68e-4adb-832e-b8afe460964b.webp', '/sonebhadra/agori-fort/agori-fort-1.jpg', '/sonebhadra/dhandharoul-dam/dhandharoul-dam-1.jpg'],
        googleImagesUrl: getGoogleImagesUrl('Salkhan Fossil Park Rihand Dam Mukha Falls', 'Sonbhadra'),
        description: 'India’s Energy Capital bordered by four states, boasting 1.4-billion-year-old fossils, lush tribal forests, Mukha falls, and Rihand Dam reservoir.',
        affinities: { forests_fossils: 96, waterfalls: 92, nature: 94, adventure: 85, hills_caves: 92, heritage: 75, spiritual: 50, ghats_culture: 40, culinary: 65 },
        budgetFit: { budget: 95, moderate: 82, luxury: 60 },
        idealDaysRange: [2, 3],
        transportFit: { cab: 94, train: 75, bus: 80 },
        highlights: [
            'Salkhan Fossil Park (1.4 Billion Year Old Fossils)',
            'Panchmukhi Prehistoric Rock Art & Caves',
            'Mukha Falls & Robertsganj Forest Trails',
            'Rihand Dam & Govind Ballabh Pant Sagar',
            'Historic Vijaygarh Fort Hilltop Trek'
        ],
        activities: [
            {
                id: 's_fossils',
                title: 'Salkhan Fossil Park Guided Geological Exploration',
                category: 'forests_fossils',
                categoryLabel: 'Forests, Fossils & Cave Art',
                icon: '🌲',
                bestTime: 'Morning (8:30 AM – 11:30 AM)',
                duration: '2.5 Hours',
                description: 'Walk among giant circular fossilized stromatolites (cyanobacteria colonies) dating back 1.4 billion years—older than the Grand Canyon and Yellowstone fossils.',
                insiderTip: 'Carry a camera with macro lens; the concentric ring patterns on the rock tree-trunks are mesmerizing.',
                image: '/sonebhadra/fossils-park/fossils-park-1.jpg',
                images: ['/sonebhadra/fossils-park/fossils-park-1.jpg', '/sonebhadra/fossils-park/fossils-park-2.jpg', '/sonebhadra/fossils-park/fossils-park-3.jpg', '/sonebhadra/fossils-park/fossils-park-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Salkhan Fossil Park Stromatolites', 'Sonbhadra'),
                tags: ['1.4 Billion Yrs Old', 'Prehistoric Fossils', 'Geological Wonder']
            },
            {
                id: 's_caves',
                title: 'Panchmukhi & Kauva Khoh Prehistoric Cave Paintings',
                category: 'forests_fossils',
                categoryLabel: 'Forests, Fossils & Cave Art',
                icon: '🎨',
                bestTime: 'Morning (9:30 AM – 12:30 PM)',
                duration: '2.5 Hours',
                description: 'Discover hidden rock shelters adorned with Mesolithic red-ochre prehistoric paintings depicting hunting scenes, rhinos, sun symbols, and ancient tribal dancers.',
                insiderTip: 'Hire a local forest guide from Robertsganj to navigate the rocky hill paths.',
                image: '/sonebhadra/sun-eco-point/sun-eco-point-1.jpg',
                images: ['/sonebhadra/sun-eco-point/sun-eco-point-1.jpg', '/sonebhadra/sun-eco-point/sun-eco-point-2.jpg', '/sonebhadra/sun-eco-point/sun-eco-point-3.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Panchmukhi Prehistoric Rock Art Caves', 'Sonbhadra'),
                tags: ['Rock Art', 'Cave Shelters', 'Stone Age Paintings']
            },
            {
                id: 's_mukha',
                title: 'Mukha Falls & Belan River Valley Excursion',
                category: 'waterfalls',
                categoryLabel: 'Waterfalls & Scenic Nature',
                icon: '🌊',
                bestTime: 'Afternoon (1:00 PM – 4:00 PM)',
                duration: '2 Hours',
                description: 'A dramatic waterfall where the Belan river drops 100+ feet over sheer red sandstone escarpments into a secluded jungle canyon.',
                insiderTip: 'Great spot for wilderness photography; avoid swimming during heavy water currents.',
                image: '/sonebhadra/mukkha-fall/mukkha-fall-1.jpg',
                images: ['/sonebhadra/mukkha-fall/mukkha-fall-1.jpg', '/sonebhadra/mukkha-fall/mukkha-fall-2.jpg', '/sonebhadra/mukkha-fall/mukkha-fall-3.jpg', '/sonebhadra/mukkha-fall/mukkha-fall-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Mukha Falls Belan River Canyon', 'Sonbhadra'),
                tags: ['Canyon Waterfall', 'Jungle Valley', 'Wilderness']
            },
            {
                id: 's_rihand',
                title: 'Rihand Dam & Govind Ballabh Pant Sagar Reservoir',
                category: 'adventure',
                categoryLabel: 'Scenic Views & Waterways',
                icon: '🏞️',
                bestTime: 'Late Afternoon (3:30 PM – 6:00 PM)',
                duration: '2 Hours',
                description: 'One of the largest artificial lakes in Asia, surrounded by forested hills and generating clean hydroelectric power.',
                insiderTip: 'The sunset over the endless reservoir horizon looks like an inland sea.',
                image: '/sonebhadra/rihand-dam/rihand-dam-1.jpg',
                images: ['/sonebhadra/rihand-dam/rihand-dam-1.jpg', '/sonebhadra/rihand-dam/rihand-dam-2.jpg', '/sonebhadra/rihand-dam/rihand-dam-3.jpg', '/sonebhadra/rihand-dam/rihand-dam-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Rihand Dam Govind Ballabh Pant Sagar', 'Sonbhadra'),
                tags: ['Mega Dam', 'Inland Sea', 'Sunset Panorama']
            },
            {
                id: 's_vijaygarh',
                title: 'Vijaygarh Fort Hilltop Adventure Trek',
                category: 'heritage',
                categoryLabel: 'Heritage & Ancient Forts',
                icon: '🏰',
                bestTime: 'Early Morning (6:30 AM – 10:30 AM)',
                duration: '3.5 Hours',
                description: 'Historic 5th-century mountain citadel set atop a 400-foot steep hill, famous for perpetual hilltop water ponds (Ram Sagar) and ancient rock inscriptions.',
                insiderTip: 'Requires climbing ~800 stone steps; carry snacks and plenty of water for the trek.',
                image: '/sonebhadra/vijaygarh-fort/vijaygarh-fort-1.jpg',
                images: ['/sonebhadra/vijaygarh-fort/vijaygarh-fort-1.jpg', '/sonebhadra/vijaygarh-fort/vijaygarh-fort-2.jpg', '/sonebhadra/vijaygarh-fort/vijaygarh-fort-3.jpg', '/sonebhadra/vijaygarh-fort/vijaygarh-fort-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Vijaygarh Fort Mountain Citadel', 'Sonbhadra'),
                tags: ['Hilltop Fort', 'Trekking', 'Ancient Inscriptions']
            }
        ]
    }
];

export const INTEREST_OPTIONS = [
    { id: 'spiritual', label: 'Spiritual & Sacred Temples', icon: '🙏', color: '#8D6E63' },
    { id: 'waterfalls', label: 'Waterfalls & Scenic Nature', icon: '🌊', color: '#00897B' },
    { id: 'heritage', label: 'Heritage & Ancient Forts', icon: '🏛️', color: '#5D4037' },
    { id: 'forests_fossils', label: 'Forests, Fossils & Cave Art', icon: '🌲', color: '#33691E' },
    { id: 'adventure', label: 'Adventure & Nature Treks', icon: '🧗', color: '#BF360C' },
    { id: 'ghats_culture', label: 'Ghats, Boating & Cultural Heritage', icon: '🚣', color: '#C6A969' }
];

export const BUDGET_OPTIONS = [
    {
        id: 'budget',
        label: 'Budget-Friendly',
        subtitle: '₹1,000 – ₹2,200 / day',
        icon: '🪙',
        image: '/varansi/Assi Ghat Varanasi/Assi Ghat Varanasi.jpg',
        desc: 'Economical sightseeing, shared transit & pocket-saver tourist entry passes.'
    },
    {
        id: 'moderate',
        label: 'Standard & Comfortable',
        subtitle: '₹2,500 – ₹4,800 / day',
        icon: '🌟',
        image: '/mirzapur/chunar-fort/chunar-fort-1.jpg',
        desc: 'Private AC cab with chauffeur, guided attraction tours & all tourist permits.'
    },
    {
        id: 'luxury',
        label: 'Premium & Luxury',
        subtitle: '₹5,500+ / day',
        icon: '👑',
        image: '/varansi/Ramnagar Fort/Ramnagar Fort.jpg',
        desc: 'VIP temple darshan, private luxury river cruises & dedicated historian guide.'
    }
];

export const TRANSPORT_OPTIONS = [
    { id: 'cab', label: 'Private Cab / Self-Drive', icon: '🚗', desc: 'Maximum flexibility across waterfalls, hills & cities' },
    { id: 'train', label: 'Train / Rail Network', icon: '🚆', desc: 'Fast, comfortable between Varanasi, Prayagraj & Mirzapur' },
    { id: 'bus', label: 'Bus / Public Transit', icon: '🚌', desc: 'Economical travel for backpackers' }
];

// Master Sightseeing & Hub Catalog for Circuit Generation and Attraction Swapping
const DESTINATION_MASTER = {
    banaras: {
        name: 'Banaras (Varanasi)',
        tagline: 'Eternal Ghats, Sacred Temples & Classical Heritage',
        image: '/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat.jpg',
        images: ['/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat.jpg', '/varansi/shri kasi vishwanath/Shri Kashi Vishwanath Temple.jpg', '/varansi/Assi Ghat Varanasi/Assi Ghat Varanasi.jpg', '/varansi/Dhamek Stupa Sarnath, (Varanasi)/Dhamek Stupa Sarnath, (Varanasi).jpg', '/varansi/Ramnagar Fort/Ramnagar Fort.jpg'],
        googleImagesUrl: getGoogleImagesUrl('Varanasi Ghats and Temples', 'Banaras'),
        coordinates: { lat: 25.3176, lng: 82.9739 },
        sights: [
            {
                id: 'b_sunrise_boat',
                place: 'Assi Ghat to Manikarnika Ghat',
                category: 'ghats_culture',
                categoryLabel: 'Ghats & Culture',
                icon: '🚣',
                activity: 'Sunrise Ganges Rowboat Cruise past 84 Historic Ghats',
                description: 'Witness Subah-e-Banaras dawn Vedic chants at Assi Ghat, followed by a serene wooden rowboat ride past morning bathers, palaces, and ancient ghats.',
                duration: '1.5 hrs',
                distFromBase: '3.5 km',
                travelTimeCab: '12 mins',
                travelTimeTrain: '—',
                travelTimeBus: '20 mins',
                cost: 250,
                image: '/varansi/Assi Ghat Varanasi/Assi Ghat Varanasi.jpg',
                images: ['/varansi/Assi Ghat Varanasi/Assi Ghat Varanasi.jpg', '/varansi/Assi Ghat Varanasi/Assi Ghat Varanasi1.jpg', '/varansi/Assi Ghat Varanasi/Assi Ghat Varanasi2.jpg', '/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Assi Ghat Sunrise Boat Cruise', 'Varanasi'),
                coordinates: { lat: 25.2985, lng: 83.0076 },
                insiderTip: 'Board by 5:45 AM to catch the pristine golden light reflecting across the river.',
                tags: ['Sunrise Cruise', '84 Ghats', 'Photography']
            },
            {
                id: 'b_vishwanath',
                place: 'Kashi Vishwanath Corridor & Temple',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🕉️',
                activity: 'Kashi Vishwanath Jyotirlinga Darshan & Sacred Corridor Walk',
                description: 'Explore the newly constructed marble corridor connecting the holy Ganges directly to the revered golden spire Jyotirlinga temple.',
                duration: '2 hrs',
                distFromBase: '1.2 km',
                travelTimeCab: '10 mins',
                travelTimeTrain: '—',
                travelTimeBus: '15 mins',
                cost: 100,
                image: '/varansi/shri kasi vishwanath/Shri Kashi Vishwanath Temple.jpg',
                images: ['/varansi/shri kasi vishwanath/Shri Kashi Vishwanath Temple.jpg', '/varansi/shri kasi vishwanath/Shri Kashi Vishwanath Temple1.jpg', '/varansi/shri kasi vishwanath/Shri Kashi Vishwanath Temple2.jpg', '/varansi/shri kasi vishwanath/Shri Kashi Vishwanath Temple3.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Kashi Vishwanath Temple Corridor', 'Varanasi'),
                coordinates: { lat: 25.3109, lng: 83.0107 },
                insiderTip: 'Deposit electronic devices at the corridor locker gate for swift security clearance.',
                tags: ['Jyotirlinga', 'Temple', 'Sacred Corridor']
            },
            {
                id: 'b_sarnath',
                place: 'Sarnath Archaeological Complex & Museum',
                category: 'heritage',
                categoryLabel: 'Heritage & History',
                icon: '🏛️',
                activity: 'Sarnath Dhamek Stupa & Ashoka Pillar Museum Tour',
                description: 'Visit the sacred deer park where Lord Buddha gave his first sermon, and view the original 4-lion Ashoka Capital housed in the ASI museum.',
                duration: '2.5 hrs',
                distFromBase: '10.5 km',
                travelTimeCab: '25 mins',
                travelTimeTrain: '—',
                travelTimeBus: '40 mins',
                cost: 150,
                image: '/varansi/Dhamek Stupa Sarnath, (Varanasi)/Dhamek Stupa Sarnath, (Varanasi).jpg',
                images: ['/varansi/Dhamek Stupa Sarnath, (Varanasi)/Dhamek Stupa Sarnath, (Varanasi).jpg', '/varansi/Dhamek Stupa Sarnath, (Varanasi)/2.jpg', '/varansi/Dhamek Stupa Sarnath, (Varanasi)/25.jpg', '/varansi/Dhamek Stupa Sarnath, (Varanasi)/Dhamek Stupa Sarnath, (Varanasi)1.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Sarnath Dhamek Stupa Ashoka Pillar', 'Varanasi'),
                coordinates: { lat: 25.3811, lng: 83.0214 },
                insiderTip: 'Hire a certified archaeological guide at the entrance for rich historical storytelling.',
                tags: ['UNESCO Site', 'Buddhism', 'Ashoka Pillar']
            },
            {
                id: 'b_aarti',
                place: 'Dashashwamedh Ghat',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🙏',
                activity: 'Dashashwamedh Ghat Grand Evening Ganga Aarti',
                description: 'High priests perform synchronized Vedic chants holding tiered brass lamps with conch shells and incense as thousands of floating diyas glow on the river.',
                duration: '1.5 hrs',
                distFromBase: '2.0 km',
                travelTimeCab: '10 mins',
                travelTimeTrain: '—',
                travelTimeBus: '15 mins',
                cost: 100,
                image: '/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat.jpg',
                images: ['/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat.jpg', '/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat1.jpg', '/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat2.jpg', '/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat3.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Dashashwamedh Ghat Ganga Aarti', 'Varanasi'),
                coordinates: { lat: 25.3076, lng: 83.0104 },
                insiderTip: 'Reserve a wooden boat seat on the river 30 minutes in advance for an unobstructed viewpoint.',
                tags: ['Ganga Aarti', 'Spiritual', 'Sacred Chants']
            },
            {
                id: 'b_ramnagar',
                place: 'Ramnagar Fort & Ganga East Bank',
                category: 'heritage',
                categoryLabel: 'Heritage & Forts',
                icon: '🏰',
                activity: 'Ramnagar Sandstone Fort & Royal Carriage Museum',
                description: '18th-century royal palace fortress overlooking the bending Ganges, preserving vintage royal palanquins, ivory carvings, and astronomical clocks.',
                duration: '1.5 hrs',
                distFromBase: '12 km',
                travelTimeCab: '30 mins',
                travelTimeTrain: '—',
                travelTimeBus: '45 mins',
                cost: 120,
                image: '/varansi/Ramnagar Fort/Ramnagar Fort.jpg',
                images: ['/varansi/Ramnagar Fort/Ramnagar Fort.jpg', '/varansi/Ramnagar Fort/Ramnagar Fort1.jpg', '/varansi/Ramnagar Fort/Ramnagar Fort2.jpg', '/varansi/Ramnagar Fort/Ramnagar Fort3.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Ramnagar Fort Royal Palace', 'Varanasi'),
                coordinates: { lat: 25.2678, lng: 83.0264 },
                insiderTip: 'Try the famous chilled rabri lassi right outside the fort main gate.',
                tags: ['Royal Fort', 'Museum', 'Mughal Architecture']
            },
            {
                id: 'b_silk',
                place: 'Thatheri Bazaar & Chowk Silk Guilds',
                category: 'ghats_culture',
                categoryLabel: 'Culture & Crafts',
                icon: '🧶',
                activity: 'Banarasi Zari Silk Weaving & Ancient Galis Walking Tour',
                description: 'Walk through historic labyrinthine alleyways to see hereditary master weavers hand-operating wooden jacquard looms to craft world-famous Banarasi sarees.',
                duration: '1.5 hrs',
                distFromBase: '1.5 km',
                travelTimeCab: 'Walking/E-Rickshaw',
                travelTimeTrain: '—',
                travelTimeBus: '—',
                cost: 50,
                image: '/varansi/Bharat Kala Bhavan Museum, (BHU Varanasi)/Bharat Kala Bhavan Museum, (BHU Varanasi).jpg',
                images: ['/varansi/Bharat Kala Bhavan Museum, (BHU Varanasi)/Bharat Kala Bhavan Museum, (BHU Varanasi).jpg', '/varansi/Bharat Kala Bhavan Museum, (BHU Varanasi)/Bharat Kala Bhavan Museum, (BHU Varanasi)1.jpg', '/varansi/Bharat Kala Bhavan Museum, (BHU Varanasi)/Bharat Kala Bhavan Museum, (BHU Varanasi)2.jpg', '/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Banarasi Silk Weaving Street Food Chowk', 'Varanasi'),
                coordinates: { lat: 25.3120, lng: 83.0080 },
                insiderTip: 'Buy directly from certified weaver cooperatives to ensure authentic pure silk zari work.',
                tags: ['Silk Weaving', 'Handloom', 'Ancient Bazaars']
            },
            {
                id: 'b_kashi_bhu',
                place: 'Shri Kashi Vishwanath Ji Temple (BHU Campus)',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🕉️',
                activity: 'New Vishwanath Temple (VT) Darshan & BHU Campus Stroll',
                description: 'Magnificent 250-foot white marble spire temple built by the Birla family inside the lush Banaras Hindu University campus, featuring Bhagavad Gita verses engraved on marble walls.',
                duration: '1.5 hrs',
                distFromBase: '7 km',
                travelTimeCab: '20 mins',
                travelTimeTrain: '—',
                travelTimeBus: '30 mins',
                cost: 50,
                image: '/varansi/Shri Kashi Vishwanath Ji Temple, BHU Campus (Varanasi)/Shri Kashi Vishwanath Ji Temple, BHU Campus (Varanasi).jpg',
                images: ['/varansi/Shri Kashi Vishwanath Ji Temple, BHU Campus (Varanasi)/Shri Kashi Vishwanath Ji Temple, BHU Campus (Varanasi).jpg', '/varansi/Shri Kashi Vishwanath Ji Temple, BHU Campus (Varanasi)/Shri Kashi Vishwanath Ji Temple, BHU Campus (Varanasi)1.jpg', '/varansi/Shri Kashi Vishwanath Ji Temple, BHU Campus (Varanasi)/Shri Kashi Vishwanath Ji Temple, BHU Campus (Varanasi)2.jpg', '/varansi/Shri Kashi Vishwanath Ji Temple, BHU Campus (Varanasi)/Shri Kashi Vishwanath Ji Temple, BHU Campus (Varanasi)3.jpg'],
                googleImagesUrl: getGoogleImagesUrl('New Vishwanath Temple BHU', 'Varanasi'),
                coordinates: { lat: 25.2677, lng: 82.9913 },
                insiderTip: 'Walk through the green BHU campus lawns in the early morning for peaceful contemplation.',
                tags: ['Birla Temple', 'BHU Campus', 'Marble Architecture']
            },
            {
                id: 'b_tulsi_manas',
                place: 'Shri Satyanarayan Tulsi Manas Temple',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🕉️',
                activity: 'Tulsi Manas White Marble Temple & Ramcharitmanas Inscriptions',
                description: 'Historic white marble shrine built at the sacred site where saint Goswami Tulsidas composed the Ramcharitmanas, with entire verses sculpted on gleaming marble walls.',
                duration: '1 hr',
                distFromBase: '3.2 km',
                travelTimeCab: '12 mins',
                travelTimeTrain: '—',
                travelTimeBus: '20 mins',
                cost: 40,
                image: '/varansi/Shri Satyanarayan Tulsi Manas Temple, (Varanasi)/Shri Satyanarayan Tulsi Manas Temple, (Varanasi).jpg',
                images: ['/varansi/Shri Satyanarayan Tulsi Manas Temple, (Varanasi)/Shri Satyanarayan Tulsi Manas Temple, (Varanasi).jpg', '/varansi/Shri Satyanarayan Tulsi Manas Temple, (Varanasi)/Shri Satyanarayan Tulsi Manas Temple, (Varanasi)1.jpg', '/varansi/Shri Satyanarayan Tulsi Manas Temple, (Varanasi)/Shri Satyanarayan Tulsi Manas Temple, (Varanasi)2.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Tulsi Manas Temple Varanasi', 'Varanasi'),
                coordinates: { lat: 25.2850, lng: 82.9990 },
                insiderTip: 'Check the mechanical puppet exhibits on the upper floor illustrating scenes from the Ramayana.',
                tags: ['Tulsidas', 'Ramcharitmanas', 'White Marble']
            },
            {
                id: 'b_batuk_bhairav',
                place: 'Shri Batuk Bhairav Temple',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🕉️',
                activity: 'Batuk Bhairav Child Deity Darshan & Sacred Blessings',
                description: 'Ancient tantric pilgrimage temple dedicated to Lord Bhairav in his youthful Batuk form, revered by devotees seeking protection from negative obstacles.',
                duration: '1 hr',
                distFromBase: '4 km',
                travelTimeCab: '15 mins',
                travelTimeTrain: '—',
                travelTimeBus: '20 mins',
                cost: 40,
                image: '/varansi/Shri Batuk Bhairav Temple, (Varanasi)/Shri Batuk Bhairav Temple, (Varanasi).jpg',
                images: ['/varansi/Shri Batuk Bhairav Temple, (Varanasi)/Shri Batuk Bhairav Temple, (Varanasi).jpg', '/varansi/Shri Batuk Bhairav Temple, (Varanasi)/Shri Batuk Bhairav Temple, (Varanasi)1.jpg', '/varansi/Shri Batuk Bhairav Temple, (Varanasi)/Shri Batuk Bhairav Temple, (Varanasi)3.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Batuk Bhairav Temple Varanasi', 'Varanasi'),
                coordinates: { lat: 25.2950, lng: 82.9970 },
                insiderTip: 'Special morning aartis here are spiritually energizing and less crowded.',
                tags: ['Batuk Bhairav', 'Spiritual Protection', 'Ancient Temple']
            },
            {
                id: 'b_bharat_kala',
                place: 'Bharat Kala Bhavan Museum (BHU)',
                category: 'heritage',
                categoryLabel: 'Heritage & History',
                icon: '🏛️',
                activity: 'Bharat Kala Bhavan Mughal Miniatures & Archaeological Treasures Tour',
                description: 'World-renowned university museum showcasing exquisite collections of Indian miniature paintings, ancient Chola bronzes, medieval textiles, and archaeological artifacts.',
                duration: '2 hrs',
                distFromBase: '6.5 km',
                travelTimeCab: '18 mins',
                travelTimeTrain: '—',
                travelTimeBus: '30 mins',
                cost: 80,
                image: '/varansi/Bharat Kala Bhavan Museum, (BHU Varanasi)/Bharat Kala Bhavan Museum, (BHU Varanasi).jpg',
                images: ['/varansi/Bharat Kala Bhavan Museum, (BHU Varanasi)/Bharat Kala Bhavan Museum, (BHU Varanasi).jpg', '/varansi/Bharat Kala Bhavan Museum, (BHU Varanasi)/Bharat Kala Bhavan Museum, (BHU Varanasi)1.jpg', '/varansi/Bharat Kala Bhavan Museum, (BHU Varanasi)/Bharat Kala Bhavan Museum, (BHU Varanasi)2.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Bharat Kala Bhavan Museum Varanasi', 'Varanasi'),
                coordinates: { lat: 25.2660, lng: 82.9920 },
                insiderTip: 'The miniature painting gallery features rare Mughal, Rajasthani, and Pahari masterworks.',
                tags: ['Art Museum', 'Mughal Miniatures', 'Archaeological Artifacts']
            },
            {
                id: 'b_bharat_mata',
                place: 'Bharat Mata Mandir MGKVP',
                category: 'heritage',
                categoryLabel: 'Heritage & History',
                icon: '🏛️',
                activity: 'Bharat Mata Relief Marble Map of Undivided India Exhibition',
                description: 'Unique national monument inaugurated by Mahatma Gandhi in 1936, housing a relief map of undivided India carved out of pristine Makrana marble showing detailed topographic elevations.',
                duration: '1 hr',
                distFromBase: '2.5 km',
                travelTimeCab: '10 mins',
                travelTimeTrain: '—',
                travelTimeBus: '15 mins',
                cost: 40,
                image: '/varansi/Bharat Mata Mandir MGKVP (Varanasi)/Bharat Mata Mandir MGKVP (Varanasi).jpg',
                images: ['/varansi/Bharat Mata Mandir MGKVP (Varanasi)/Bharat Mata Mandir MGKVP (Varanasi).jpg', '/varansi/Bharat Mata Mandir MGKVP (Varanasi)/Bharat Mata Mandir MGKVP (Varanasi)1.jpg', '/varansi/Bharat Mata Mandir MGKVP (Varanasi)/Bharat Mata Mandir MGKVP (Varanasi)2.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Bharat Mata Mandir Varanasi', 'Varanasi'),
                coordinates: { lat: 25.3175, lng: 82.9890 },
                insiderTip: 'Observe the precise mountain peaks, river valleys, and ocean depths carved on the marble floor.',
                tags: ['Mahatma Gandhi', 'Marble Map', 'Freedom Movement']
            },
            {
                id: 'b_nepali_temple',
                place: 'Nepali Temple (Kathwala Wooden Temple)',
                category: 'heritage',
                categoryLabel: 'Heritage & History',
                icon: '🏛️',
                activity: 'Nepali Kathwala Temple Hand-Carved Terracotta & Woodwork Walk',
                description: '19th-century pagoda-style wooden temple built by the King of Nepal on Lalita Ghat, famed for its intricate Himalayan wood carvings reminiscent of Kathmandu’s Pashupatinath.',
                duration: '1 hr',
                distFromBase: '1.8 km',
                travelTimeCab: 'Walking/Ghat Walk',
                travelTimeTrain: '—',
                travelTimeBus: '—',
                cost: 40,
                image: '/varansi/Nepali Temple/Nepali Temple.jpg',
                images: ['/varansi/Nepali Temple/Nepali Temple.jpg', '/varansi/Nepali Temple/Nepali Temple1.jpg', '/varansi/Nepali Temple/Nepali Temple2.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Nepali Temple Lalita Ghat Varanasi', 'Varanasi'),
                coordinates: { lat: 25.3095, lng: 83.0125 },
                insiderTip: 'Sit on the riverfront terrace for one of the most serene views of the morning Ganges.',
                tags: ['Pagoda Temple', 'Himalayan Woodwork', 'Lalita Ghat']
            },
            {
                id: 'b_tibetan_temple',
                place: 'Tibetan Buddhist Temple (Sarnath)',
                category: 'heritage',
                categoryLabel: 'Heritage & History',
                icon: '🏛️',
                activity: 'Tibetan Temple Tibetan Frescoes & Golden Shakyamuni Darshan',
                description: 'Colorful Tibetan monastery in Sarnath featuring traditional Tibetan Buddhist prayer wheels, vibrant thangka wall paintings, and a grand golden statue of Shakyamuni Buddha.',
                duration: '1 hr',
                distFromBase: '10.8 km',
                travelTimeCab: '25 mins',
                travelTimeTrain: '—',
                travelTimeBus: '40 mins',
                cost: 50,
                image: '/varansi/Tibetan Temple, (Varanasi)/Tibetan Temple, (Varanasi).jpg',
                images: ['/varansi/Tibetan Temple, (Varanasi)/Tibetan Temple, (Varanasi).jpg', '/varansi/Tibetan Temple, (Varanasi)/Tibetan Temple, (Varanasi)1.jpg', '/varansi/Tibetan Temple, (Varanasi)/Tibetan Temple, (Varanasi)2.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Tibetan Temple Sarnath Varanasi', 'Varanasi'),
                coordinates: { lat: 25.3780, lng: 83.0230 },
                insiderTip: 'Spin the prayer wheels along the outer perimeter while circumambulating the main prayer hall.',
                tags: ['Tibetan Monastery', 'Thangka Art', 'Buddhist Peace']
            },
            {
                id: 'b_sankatmochan',
                place: 'Shri Sankat Mochan Hanuman Temple',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🕉️',
                activity: 'Sankat Mochan Temple Darshan & Besan Ladoo Prasad',
                description: 'Revered temple established by Goswami Tulsidas on the banks of the Assi River, renowned for its peaceful spiritual aura and evening aarti.',
                duration: '1.5 hrs',
                distFromBase: '3.5 km',
                travelTimeCab: '12 mins',
                travelTimeTrain: '—',
                travelTimeBus: '20 mins',
                cost: 50,
                image: '/varansi/Shri Sankat Mochan Hanuman Temple, (Varanasi)/Shri Sankat Mochan Hanuman Temple, (Varanasi).jpg',
                images: ['/varansi/Shri Sankat Mochan Hanuman Temple, (Varanasi)/Shri Sankat Mochan Hanuman Temple, (Varanasi).jpg', '/varansi/Shri Sankat Mochan Hanuman Temple, (Varanasi)/Shri Sankat Mochan Hanuman Temple, (Varanasi)1.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Sankat Mochan Temple Varanasi', 'Varanasi'),
                coordinates: { lat: 25.2825, lng: 82.9980 },
                insiderTip: 'Taste the legendary warm besan ladoos offered as sacred prasad.',
                tags: ['Tulsidas Temple', 'Hanuman Darshan', 'Spiritual Energy']
            },
            {
                id: 'b_durgakund',
                place: 'Shree Durga Mata Mandir Durgakund',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🕉️',
                activity: 'Historic Red Stone Durga Kund Temple Darshan',
                description: 'Magnificent 18th-century red ochre Nagara-style temple dedicated to Goddess Durga, featuring an ancient holy water kund and multi-tiered carved shikhara.',
                duration: '1 hr',
                distFromBase: '3 km',
                travelTimeCab: '10 mins',
                travelTimeTrain: '—',
                travelTimeBus: '15 mins',
                cost: 50,
                image: '/varansi/Shree Durga Mata Mandir Durgakund Varanasi/Shree Durga Mata Mandir Durgakund Varanasi.jpg',
                images: ['/varansi/Shree Durga Mata Mandir Durgakund Varanasi/Shree Durga Mata Mandir Durgakund Varanasi.jpg', '/varansi/Shree Durga Mata Mandir Durgakund Varanasi/Shree Durga Mata Mandir Durgakund Varanasi1.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Durga Kund Temple Varanasi', 'Varanasi'),
                coordinates: { lat: 25.2880, lng: 82.9995 },
                insiderTip: 'Visit during morning chanting hours for an uplifting meditative experience.',
                tags: ['Nagara Architecture', 'Durga Shrine', 'Historic Kund']
            }
        ]
    },
    allahabad: {
        name: 'Allahabad (Prayagraj)',
        tagline: 'Sacred Triveni Sangam, Grand Forts & Cultural Legacy',
        image: '/allahabad/triveni-sangam/triveni-sangam-1.jpg',
        images: ['/allahabad/triveni-sangam/triveni-sangam-1.jpg', '/allahabad/allahabad-fort/allahabad-fort-1.jpg', '/allahabad/anand-bhawan/anand-bhawan-1.jpg', '/allahabad/khusro-bagh/khusro-bagh-1.jpg'],
        googleImagesUrl: getGoogleImagesUrl('Triveni Sangam Allahabad Fort', 'Prayagraj'),
        coordinates: { lat: 25.4358, lng: 81.8463 },
        sights: [
            {
                id: 'a_sangam',
                place: 'Triveni Sangam Ghats',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🙏',
                activity: 'Triveni Sangam Confluence Boat Ride & Holy Snan',
                description: 'Take a boat ride to the exact meeting point where the greenish waters of Yamuna merge with the pale waters of Ganga and invisible Saraswati.',
                duration: '2 hrs',
                distFromBase: '6.5 km',
                travelTimeCab: '18 mins',
                travelTimeTrain: '—',
                travelTimeBus: '30 mins',
                cost: 200,
                image: '/allahabad/triveni-sangam/triveni-sangam-1.jpg',
                images: ['/allahabad/triveni-sangam/triveni-sangam-1.jpg', '/allahabad/triveni-sangam/triveni-sangam-2.jpg', '/allahabad/triveni-sangam/triveni-sangam-3.jpg', '/allahabad/triveni-sangam/triveni-sangam-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Triveni Sangam Ghats Boat Ride', 'Prayagraj'),
                coordinates: { lat: 25.4243, lng: 81.8845 },
                insiderTip: 'From October to March, carry bird grain to feed thousands of migratory Siberian seagulls.',
                tags: ['Holy Sangam', 'Boat Ride', 'Seagulls']
            },
            {
                id: 'a_fort',
                place: 'Allahabad Fort & Patalpuri Temple',
                category: 'heritage',
                categoryLabel: 'Heritage & Forts',
                icon: '🏰',
                activity: 'Historic Akbar Fort, Patalpuri & Akshayavat Tree',
                description: 'Grand 1583 AD sandstone fortress built by Emperor Akbar on the banks of Yamuna, housing the underground Patalpuri shrine and the immortal Akshayavat tree.',
                duration: '1.5 hrs',
                distFromBase: '5.0 km',
                travelTimeCab: '15 mins',
                travelTimeTrain: '—',
                travelTimeBus: '25 mins',
                cost: 80,
                image: '/allahabad/allahabad-fort/allahabad-fort-1.jpg',
                images: ['/allahabad/allahabad-fort/allahabad-fort-1.jpg', '/allahabad/allahabad-fort/allahabad-fort-2.jpg', '/allahabad/allahabad-fort/allahabad-fort-3.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Allahabad Akbar Fort Akshayavat', 'Prayagraj'),
                coordinates: { lat: 25.4300, lng: 81.8760 },
                insiderTip: 'Keep a government ID handy for entry into the fort army-managed precinct.',
                tags: ['Akbar Fort', 'Akshayavat', 'Mughal Architecture']
            },
            {
                id: 'a_hanuman',
                place: 'Bade Hanuman Ji (Letey Hanuman)',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🕉️',
                activity: 'Bade Hanuman Ji (Subterranean Reclining Hanuman) Darshan',
                description: 'Unique subterranean temple enshrining a 20-foot reclining idol of Lord Hanuman, submerged during peak Ganga monsoon floods.',
                duration: '1 hr',
                distFromBase: '5.5 km',
                travelTimeCab: '15 mins',
                travelTimeTrain: '—',
                travelTimeBus: '25 mins',
                cost: 50,
                image: '/allahabad/bade-hanuman/bade-hanuman-1.jpg',
                images: ['/allahabad/bade-hanuman/bade-hanuman-1.jpg', '/allahabad/bade-hanuman/bade-hanuman-2.jpg', '/allahabad/bade-hanuman/bade-hanuman-3.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Letey Hanuman Ji Bade Mandir', 'Prayagraj'),
                coordinates: { lat: 25.4280, lng: 81.8790 },
                insiderTip: 'Tuesday and Saturday mornings have vibrant vermilion (sindoor) pujas.',
                tags: ['Reclining Hanuman', 'Rare Temple', 'Spiritual Energy']
            },
            {
                id: 'a_anand_bhawan',
                place: 'Anand Bhawan & Jawahar Planetarium',
                category: 'heritage',
                categoryLabel: 'Heritage & History',
                icon: '🏛️',
                activity: 'Anand Bhawan Freedom Mansion & Sky Planetarium Tour',
                description: 'The historic ancestral residence of the Nehru family showcasing original rooms, memorabilia from India’s independence struggle, and celestial planetarium shows.',
                duration: '2 hrs',
                distFromBase: '3.0 km',
                travelTimeCab: '10 mins',
                travelTimeTrain: '—',
                travelTimeBus: '15 mins',
                cost: 120,
                image: '/allahabad/anand-bhawan/anand-bhawan-1.jpg',
                images: ['/allahabad/anand-bhawan/anand-bhawan-1.jpg', '/allahabad/anand-bhawan/anand-bhawan-2.jpg', '/allahabad/anand-bhawan/anand-bhawan-3.jpg', '/allahabad/anand-bhawan/anand-bhawan-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Anand Bhawan Planetarium', 'Prayagraj'),
                coordinates: { lat: 25.4594, lng: 81.8596 },
                insiderTip: 'Book the 30-minute sky show at the Jawahar Planetarium upon arrival.',
                tags: ['Freedom Movement', 'Mansion', 'Planetarium']
            },
            {
                id: 'a_khusro',
                place: 'Khusro Bagh Mughal Complex',
                category: 'heritage',
                categoryLabel: 'Heritage & Gardens',
                icon: '🌿',
                activity: 'Khusro Bagh Mughal Fresco Garden & Mausoleums',
                description: 'Sprawling quadrilateral walled Mughal garden with intricately carved red sandstone mausoleums of Prince Khusrau and sweet Allahabad Surkha guava orchards.',
                duration: '1.5 hrs',
                distFromBase: '2.5 km',
                travelTimeCab: '10 mins',
                travelTimeTrain: '—',
                travelTimeBus: '15 mins',
                cost: 50,
                image: '/allahabad/khusro-bagh/khusro-bagh-1.jpg',
                images: ['/allahabad/khusro-bagh/khusro-bagh-1.jpg', '/allahabad/khusro-bagh/khusro-bagh-2.jpg', '/allahabad/khusro-bagh/khusro-bagh-3.jpg', '/allahabad/khusro-bagh/khusro-bagh-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Khusro Bagh Mughal Tombs', 'Prayagraj'),
                coordinates: { lat: 25.4468, lng: 81.8252 },
                insiderTip: 'Late afternoons provide the best lighting for photographing Persian stone jaalis.',
                tags: ['Mughal Tombs', 'Persian Art', 'Guava Orchards']
            }
        ]
    },
    mirzapur: {
        name: 'Mirzapur',
        tagline: 'Cascading Waterfalls, Vindhyavasini Shaktipeeth & Hills',
        image: '/mirzapur/wyndham-falls/wyndham-falls-1.jpg',
        images: ['/mirzapur/wyndham-falls/wyndham-falls-1.jpg', '/mirzapur/chunar-fort/chunar-fort-1.jpg', '/mirzapur/vindhyavasini/vindhyavasini-1.jpg', '/mirzapur/tanda-falls/tanda-falls-1.jpg', '/mirzapur/lakhaniya-dari/lakhaniya-dari-1.jpg', '/mirzapur/pakka-ghat/pakka-ghat-1.jpg'],
        googleImagesUrl: getGoogleImagesUrl('Wyndham Falls Chunar Fort Vindhyachal', 'Mirzapur'),
        coordinates: { lat: 25.1337, lng: 82.5644 },
        sights: [
            {
                id: 'm_wyndham',
                place: 'Wyndham Falls & Nature Gorge',
                category: 'waterfalls',
                categoryLabel: 'Waterfalls & Scenic Nature',
                icon: '🌊',
                activity: 'Wyndham Falls Rocky Stepping Pools & Nature Hike',
                description: 'Picturesque tiered waterfall cascading through rocky Vindhyan red sandstone crags, surrounded by peaceful forests and scenic picnic viewpoints.',
                duration: '2.5 hrs',
                distFromBase: '14 km',
                travelTimeCab: '25 mins',
                travelTimeTrain: '—',
                travelTimeBus: '40 mins',
                cost: 80,
                image: '/mirzapur/wyndham-falls/wyndham-falls-1.jpg',
                images: ['/mirzapur/wyndham-falls/wyndham-falls-1.jpg', '/mirzapur/wyndham-falls/wyndham-falls-2.jpg', '/mirzapur/wyndham-falls/wyndham-falls-3.jpg', '/mirzapur/wyndham-falls/wyndham-falls-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Wyndham Falls Mirzapur Waterfalls', 'Mirzapur'),
                coordinates: { lat: 25.0744, lng: 82.5831 },
                insiderTip: 'Wear sports shoes with firm rubber grip on wet rocks; carry drinking water.',
                tags: ['Waterfall Trek', 'Natural Pools', 'Scenic Gorge']
            },
            {
                id: 'm_lakhaniya',
                place: 'Lakhaniya Dari Canyon Waterfall',
                category: 'waterfalls',
                categoryLabel: 'Waterfalls & Scenic Nature',
                icon: '🌊',
                activity: 'Lakhaniya Dari Canyon Trek & Deep Waterfall Plunge Pool',
                description: 'Grand natural waterfall hidden deep within a prehistoric sandstone boulder canyon, plunging into a clear turquoise natural pool surrounded by dense forest.',
                duration: '3 hrs',
                distFromBase: '35 km',
                travelTimeCab: '45 mins',
                travelTimeTrain: '—',
                travelTimeBus: '1 hr',
                cost: 80,
                image: '/mirzapur/lakhaniya-dari/lakhaniya-dari-1.jpg',
                images: ['/mirzapur/lakhaniya-dari/lakhaniya-dari-1.jpg', '/mirzapur/lakhaniya-dari/lakhaniya-dari-2.jpg', '/mirzapur/lakhaniya-dari/lakhaniya-dari-3.jpg', '/mirzapur/lakhaniya-dari/lakhaniya-dari-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Lakhaniya Dari Waterfall Mirzapur', 'Mirzapur'),
                coordinates: { lat: 25.0420, lng: 82.9150 },
                insiderTip: 'Carry trekking shoes and waterproof phone cases for boulder crossing.',
                tags: ['Canyon Waterfall', 'Boulder Trek', 'Forest Gorge']
            },
            {
                id: 'm_tanda',
                place: 'Tanda Falls & Forest Cascade',
                category: 'waterfalls',
                categoryLabel: 'Waterfalls & Scenic Nature',
                icon: '🌊',
                activity: 'Tanda Falls Stepping Terraces & Scenic Forest Pool',
                description: 'Tranquil natural stepped waterfall surrounded by scrub forests and migratory birds, perfect for a refreshing afternoon stroll.',
                duration: '1.5 hrs',
                distFromBase: '12 km',
                travelTimeCab: '20 mins',
                travelTimeTrain: '—',
                travelTimeBus: '35 mins',
                cost: 50,
                image: '/mirzapur/tanda-falls/tanda-falls-1.jpg',
                images: ['/mirzapur/tanda-falls/tanda-falls-1.jpg', '/mirzapur/tanda-falls/tanda-falls-2.jpg', '/mirzapur/tanda-falls/tanda-falls-3.jpg', '/mirzapur/tanda-falls/tanda-falls-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Tanda Falls Mirzapur', 'Mirzapur'),
                coordinates: { lat: 25.0920, lng: 82.5980 },
                insiderTip: 'Carry a light pair of binoculars to spot kingfishers and painted storks.',
                tags: ['Forest Walk', 'Bird Watching', 'Stepped Waterfall']
            },
            {
                id: 'm_sirsi',
                place: 'Sirsi Dam Waterfall Cascades',
                category: 'waterfalls',
                categoryLabel: 'Waterfalls & Scenic Nature',
                icon: '🌊',
                activity: 'Sirsi Dam Reservoir Lake & Foaming Water Cascades',
                description: 'Sprawling water reservoir nestled in rolling green hills where overflow waters create dramatic foaming rapids and quiet scenic viewpoints.',
                duration: '2 hrs',
                distFromBase: '38 km',
                travelTimeCab: '50 mins',
                travelTimeTrain: '—',
                travelTimeBus: '1.2 hrs',
                cost: 50,
                image: '/mirzapur/wyndham-falls/wyndham-falls-2.jpg',
                images: ['/mirzapur/wyndham-falls/wyndham-falls-2.jpg', '/mirzapur/wyndham-falls/wyndham-falls-3.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Sirsi Dam Waterfalls Mirzapur', 'Mirzapur'),
                coordinates: { lat: 24.9650, lng: 82.6850 },
                insiderTip: 'Great location for landscape photography during mid-day and early afternoon.',
                tags: ['Dam Reservoir', 'Cascades', 'Green Hills']
            },
            {
                id: 'm_vindhyachal',
                place: 'Maa Vindhyavasini Shaktipeeth & Ashtabhuja',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🙏',
                activity: 'Vindhyachal Corridor Darshan & Ashtabhuja Hill Ropeway',
                description: 'Sacred 51 Shaktipeeth pilgrimage completing the holy triangle: Maa Vindhyavasini (Goddess of Wealth), Kali Khoh cave shrine, and Ashtabhuja ropeway with hilltop views.',
                duration: '3 hrs',
                distFromBase: '8 km',
                travelTimeCab: '15 mins',
                travelTimeTrain: '—',
                travelTimeBus: '25 mins',
                cost: 150,
                image: '/mirzapur/vindhyavasini/vindhyavasini-1.jpg',
                images: ['/mirzapur/vindhyavasini/vindhyavasini-1.jpg', '/mirzapur/vindhyavasini/vindhyavasini-2.jpg', '/mirzapur/ashtabhuja/ashtabhuja-1.jpg', '/mirzapur/kali-khoh/kali-khoh-1.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Maa Vindhyavasini Temple Ashtabhuja', 'Vindhyachal Mirzapur'),
                coordinates: { lat: 25.1667, lng: 82.5167 },
                insiderTip: 'Use the newly built Vindhya Corridor for fast and smooth darshan without long queues.',
                tags: ['Shaktipeeth', 'Ropeway', 'Hilltop Shrine']
            },
            {
                id: 'm_ashtabhuja',
                place: 'Ashtabhuja Devi Hilltop Temple & Ropeway',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🕉️',
                activity: 'Ashtabhuja Temple Darshan & Vindhya Panoramic Vista',
                description: 'Sacred hilltop shrine dedicated to Goddess Saraswati, accessed by a scenic hill ropeway offering breathtaking views of the Vindhya plateau and Ganga.',
                duration: '1.5 hrs',
                distFromBase: '9 km',
                travelTimeCab: '15 mins',
                travelTimeTrain: '—',
                travelTimeBus: '25 mins',
                cost: 80,
                image: '/mirzapur/ashtabhuja/ashtabhuja-1.jpg',
                images: ['/mirzapur/ashtabhuja/ashtabhuja-1.jpg', '/mirzapur/ashtabhuja/ashtabhuja-2.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Ashtabhuja Temple Mirzapur', 'Mirzapur'),
                coordinates: { lat: 25.1580, lng: 82.5080 },
                insiderTip: 'Take the ropeway for scenic views of the holy triangle.',
                tags: ['Hilltop Temple', 'Ropeway', 'Scenic Views']
            },
            {
                id: 'm_kalikhoh',
                place: 'Kali Khoh Cave Temple',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🕉️',
                activity: 'Kali Khoh Ancient Cave Shrine Pilgrimage',
                description: 'Mystic cave shrine nestled in the hill slope dedicated to Goddess Mahakali, completing the second corner of the Vindhyachal Trikon Parikrama.',
                duration: '1 hr',
                distFromBase: '8.5 km',
                travelTimeCab: '15 mins',
                travelTimeTrain: '—',
                travelTimeBus: '20 mins',
                cost: 50,
                image: '/mirzapur/kali-khoh/kali-khoh-1.jpg',
                images: ['/mirzapur/kali-khoh/kali-khoh-1.jpg', '/mirzapur/kali-khoh/kali-khoh-2.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Kali Khoh Temple Mirzapur', 'Mirzapur'),
                coordinates: { lat: 25.1610, lng: 82.5120 },
                insiderTip: 'Serene meditative atmosphere nestled inside natural rock formations.',
                tags: ['Cave Temple', 'Trikon Parikrama', 'Spiritual Shrine']
            },
            {
                id: 'm_lalbhairav',
                place: 'Lal Bhairav Mandir',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🕉️',
                activity: 'Lal Bhairav Protective Guardian Deity Darshan',
                description: 'Sacred guardian deity temple of the Vindhyachal pilgrimage, where devotees pay respects to seek spiritual blessings and protection.',
                duration: '45 mins',
                distFromBase: '7 km',
                travelTimeCab: '12 mins',
                travelTimeTrain: '—',
                travelTimeBus: '18 mins',
                cost: 40,
                image: '/mirzapur/lal-bhairav/lal-bhairav-1.jpg',
                images: ['/mirzapur/lal-bhairav/lal-bhairav-1.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Lal Bhairav Mandir Mirzapur', 'Mirzapur'),
                coordinates: { lat: 25.1550, lng: 82.5200 },
                insiderTip: 'Traditional stop after completing Maa Vindhyavasini darshan.',
                tags: ['Guardian Deity', 'Sacred Temple', 'Vindhyachal']
            },
            {
                id: 'm_pakkaghat',
                place: 'Pakka Ghat Historic Ganga Riverfront & Aarti',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🙏',
                activity: 'Pakka Ghat Sandstone Steps & Evening River Aarti',
                description: 'Mirzapur’s historic carved red sandstone riverfront ghat overlooking the wide Ganges, famous for serene evening breeze, boat rides, and deep tranquility.',
                duration: '1.5 hrs',
                distFromBase: '2 km',
                travelTimeCab: '8 mins',
                travelTimeTrain: '—',
                travelTimeBus: '12 mins',
                cost: 50,
                image: '/mirzapur/pakka-ghat/pakka-ghat-1.jpg',
                images: ['/mirzapur/pakka-ghat/pakka-ghat-1.jpg', '/mirzapur/pakka-ghat/pakka-ghat-2.jpg', '/mirzapur/pakka-ghat/pakka-ghat-3.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Pakka Ghat Mirzapur', 'Mirzapur'),
                coordinates: { lat: 25.1520, lng: 82.5680 },
                insiderTip: 'Peaceful alternative to Varanasi ghats with authentic local heritage architecture.',
                tags: ['Historic Ghat', 'Ganga Aarti', 'Sandstone Carvings']
            },
            {
                id: 'm_chunar',
                place: 'Chunar Fort on Ganga Cliff',
                category: 'heritage',
                categoryLabel: 'Heritage & Ancient Forts',
                icon: '🏰',
                activity: '56 BC Chunar Fort & Ganga Cliff Viewpoint Exploration',
                description: 'Impregnable hilltop fortress fought over by Sher Shah Suri and Warren Hastings, featuring the Sonwa Mandap and a 180° panorama of the curving Ganges river.',
                duration: '2 hrs',
                distFromBase: '32 km',
                travelTimeCab: '45 mins',
                travelTimeTrain: '35 mins',
                travelTimeBus: '1 hr',
                cost: 100,
                image: '/mirzapur/chunar-fort/chunar-fort-1.jpg',
                images: ['/mirzapur/chunar-fort/chunar-fort-1.jpg', '/mirzapur/chunar-fort/chunar-fort-2.jpg', '/mirzapur/chunar-fort/chunar-fort-3.jpg', '/mirzapur/chunar-fort/chunar-fort-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Chunar Fort Ganga View', 'Mirzapur'),
                coordinates: { lat: 25.1278, lng: 82.8767 },
                insiderTip: 'Sunset over the curving Ganga from the fort ramparts is a photographer’s dream.',
                tags: ['Sher Shah Suri', 'Cliff Fort', 'Ganga Panorama']
            },
            {
                id: 'm_ghanta',
                place: 'Ghanta Ghar Victorian Clock Tower & Bazaars',
                category: 'heritage',
                categoryLabel: 'Heritage & History',
                icon: '🏛️',
                activity: 'Mirzapur 1891 Victorian Red Sandstone Clock Tower Walk',
                description: 'Historic colonial clock tower built of finely carved Chunar sandstone, standing tall in the heart of Mirzapur’s historic brass and carpet market squares.',
                duration: '1 hr',
                distFromBase: '1 km',
                travelTimeCab: '5 mins',
                travelTimeTrain: '—',
                travelTimeBus: '—',
                cost: 40,
                image: '/mirzapur/ghanta-ghar/ghanta-ghar-1.jpg',
                images: ['/mirzapur/ghanta-ghar/ghanta-ghar-1.jpg', '/mirzapur/ghanta-ghar/ghanta-ghar-2.jpg', '/mirzapur/ghanta-ghar/ghanta-ghar-3.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Ghanta Ghar Mirzapur Clock Tower', 'Mirzapur'),
                coordinates: { lat: 25.1510, lng: 82.5690 },
                insiderTip: 'Try the famous local jalebis and rabri in clay cups right next to the tower.',
                tags: ['Clock Tower', 'Sandstone Carvings', 'Heritage Market']
            },
            {
                id: 'm_crafts',
                place: 'Mirzapur Carpet & Brass Guilds',
                category: 'ghats_culture',
                categoryLabel: 'Culture & Crafts',
                icon: '🧶',
                activity: 'Handcrafted Persian Carpet Looms & Brass Guild Tour',
                description: 'Visit traditional artisan workshops to watch hereditary master craftspeople weave hand-knotted woolen carpets and cast bell-metal utensils.',
                duration: '1.5 hrs',
                distFromBase: '4 km',
                travelTimeCab: '10 mins',
                travelTimeTrain: '—',
                travelTimeBus: '15 mins',
                cost: 50,
                image: '/mirzapur/pakka-ghat/pakka-ghat-1.jpg',
                images: ['/mirzapur/pakka-ghat/pakka-ghat-1.jpg', '/mirzapur/pakka-ghat/pakka-ghat-2.jpg', '/mirzapur/lal-bhairav/lal-bhairav-1.jpg', '/mirzapur/ghanta-ghar/ghanta-ghar-1.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Mirzapur Handmade Woolen Carpet Brass', 'Mirzapur'),
                coordinates: { lat: 25.1480, lng: 82.5720 },
                insiderTip: 'GI-tagged Mirzapur woolen dhurries make authentic, lightweight take-home souvenirs.',
                tags: ['GI Tag Heritage', 'Woolen Carpets', 'Brass Casting']
            }
        ]
    },
    sonbhadra: {
        name: 'Sonbhadra',
        tagline: 'Fossil Parks, Prehistoric Cave Art, Forests & Giant Dams',
        image: '/sonebhadra/fossils-park/fossils-park-1.jpg',
        images: ['/sonebhadra/fossils-park/fossils-park-1.jpg', '/sonebhadra/vijaygarh-fort/vijaygarh-fort-1.jpg', '/sonebhadra/mukkha-fall/mukkha-fall-1.jpg', '/sonebhadra/rihand-dam/rihand-dam-1.jpg', '/sonebhadra/agori-fort/agori-fort-1.jpg', '/sonebhadra/dhandharoul-dam/dhandharoul-dam-1.jpg'],
        googleImagesUrl: getGoogleImagesUrl('Salkhan Fossil Park Rihand Dam Mukha Falls', 'Sonbhadra'),
        coordinates: { lat: 24.6860, lng: 83.0640 },
        sights: [
            {
                id: 's_fossils',
                place: 'Salkhan Fossil Park',
                category: 'forests_fossils',
                categoryLabel: 'Forests, Fossils & Cave Art',
                icon: '🌲',
                activity: 'Salkhan Fossil Park Guided Geological Exploration',
                description: 'Walk among 1.4-billion-year-old fossilized stromatolites (cyanobacteria tree rings) that date back to the Mesoproterozoic era—older than the Grand Canyon fossils.',
                duration: '2.5 hrs',
                distFromBase: '15 km',
                travelTimeCab: '25 mins',
                travelTimeTrain: '—',
                travelTimeBus: '40 mins',
                cost: 80,
                image: '/sonebhadra/fossils-park/fossils-park-1.jpg',
                images: ['/sonebhadra/fossils-park/fossils-park-1.jpg', '/sonebhadra/fossils-park/fossils-park-2.jpg', '/sonebhadra/fossils-park/fossils-park-3.jpg', '/sonebhadra/fossils-park/fossils-park-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Salkhan Fossil Park Stromatolites', 'Sonbhadra'),
                coordinates: { lat: 24.5886, lng: 83.0886 },
                insiderTip: 'Carry a camera with a macro mode to capture the intricate concentric rings on the petrified tree trunks.',
                tags: ['1.4 Billion Yrs Old', 'Geological Wonder', 'Fossil Forest']
            },
            {
                id: 's_caves',
                place: 'Panchmukhi & Kauva Khoh Caves',
                category: 'forests_fossils',
                categoryLabel: 'Forests, Fossils & Cave Art',
                icon: '🎨',
                activity: 'Panchmukhi Prehistoric Red-Ochre Cave Paintings Exploration',
                description: 'Discover secluded rock shelters adorned with Stone Age Mesolithic cave art depicting hunting parties, wild rhinos, sun symbols, and ancient dancers.',
                duration: '2 hrs',
                distFromBase: '22 km',
                travelTimeCab: '35 mins',
                travelTimeTrain: '—',
                travelTimeBus: '50 mins',
                cost: 50,
                image: '/sonebhadra/sun-eco-point/sun-eco-point-1.jpg',
                images: ['/sonebhadra/sun-eco-point/sun-eco-point-1.jpg', '/sonebhadra/sun-eco-point/sun-eco-point-2.jpg', '/sonebhadra/sun-eco-point/sun-eco-point-3.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Panchmukhi Prehistoric Rock Art Caves', 'Sonbhadra'),
                coordinates: { lat: 24.6200, lng: 83.0500 },
                insiderTip: 'Hire a knowledgeable local forest guide in Robertsganj to easily spot hidden cave crevices.',
                tags: ['Prehistoric Art', 'Cave Shelters', 'Stone Age Paintings']
            },
            {
                id: 's_mukha',
                place: 'Mukha Falls & Belan Canyon',
                category: 'waterfalls',
                categoryLabel: 'Waterfalls & Scenic Nature',
                icon: '🌊',
                activity: 'Mukha Falls Jungle Trek & Sandstone Canyon Gorge',
                description: 'Dramatic waterfall where the Belan River plunges over 100 feet of sheer red sandstone cliff faces into a pristine jungle canyon.',
                duration: '2 hrs',
                distFromBase: '40 km',
                travelTimeCab: '55 mins',
                travelTimeTrain: '—',
                travelTimeBus: '1.3 hrs',
                cost: 60,
                image: '/sonebhadra/mukkha-fall/mukkha-fall-1.jpg',
                images: ['/sonebhadra/mukkha-fall/mukkha-fall-1.jpg', '/sonebhadra/mukkha-fall/mukkha-fall-2.jpg', '/sonebhadra/mukkha-fall/mukkha-fall-3.jpg', '/sonebhadra/mukkha-fall/mukkha-fall-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Mukha Falls Belan River Canyon', 'Sonbhadra'),
                coordinates: { lat: 24.5500, lng: 83.1500 },
                insiderTip: 'Spectacular wilderness photo opportunities; remain on marked viewing perimeters.',
                tags: ['Canyon Waterfall', 'Jungle Valley', 'Wilderness']
            },
            {
                id: 's_rihand',
                place: 'Rihand Dam & Govind Ballabh Pant Sagar',
                category: 'adventure',
                categoryLabel: 'Scenic Views & Waterways',
                icon: '🏞️',
                activity: 'Govind Ballabh Pant Sagar Inland Sea Sunset View',
                description: 'Marvel at one of Asia’s largest artificial lakes, framed by emerald Vindhyan ridges and generating clean hydroelectric energy.',
                duration: '2 hrs',
                distFromBase: '65 km',
                travelTimeCab: '1.2 hrs',
                travelTimeTrain: '—',
                travelTimeBus: '1.8 hrs',
                cost: 50,
                image: '/sonebhadra/rihand-dam/rihand-dam-1.jpg',
                images: ['/sonebhadra/rihand-dam/rihand-dam-1.jpg', '/sonebhadra/rihand-dam/rihand-dam-2.jpg', '/sonebhadra/rihand-dam/rihand-dam-3.jpg', '/sonebhadra/rihand-dam/rihand-dam-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Rihand Dam Govind Ballabh Pant Sagar', 'Sonbhadra'),
                coordinates: { lat: 24.2000, lng: 83.0300 },
                insiderTip: 'Sunset over the vast reservoir gives the illusion of being at an endless seaside shore.',
                tags: ['Mega Dam', 'Inland Sea', 'Sunset Panorama']
            },
            {
                id: 's_vijaygarh',
                place: 'Vijaygarh Fort Hilltop Citadel',
                category: 'heritage',
                categoryLabel: 'Heritage & Forts',
                icon: '🏰',
                activity: '5th-Century Vijaygarh Fort Mountain Citadel Trek',
                description: 'Climb 400 feet up to the ancient mountain citadel famous for perennial hilltop sweetwater reservoirs (Ram Sagar) and ancient rock inscriptions.',
                duration: '3 hrs',
                distFromBase: '30 km',
                travelTimeCab: '45 mins',
                travelTimeTrain: '—',
                travelTimeBus: '1 hr',
                cost: 60,
                image: '/sonebhadra/vijaygarh-fort/vijaygarh-fort-1.jpg',
                images: ['/sonebhadra/vijaygarh-fort/vijaygarh-fort-1.jpg', '/sonebhadra/vijaygarh-fort/vijaygarh-fort-2.jpg', '/sonebhadra/vijaygarh-fort/vijaygarh-fort-3.jpg', '/sonebhadra/vijaygarh-fort/vijaygarh-fort-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Vijaygarh Fort Mountain Citadel', 'Sonbhadra'),
                coordinates: { lat: 24.5800, lng: 83.2200 },
                insiderTip: 'Requires climbing ~750 stone steps; start early in the morning with ample drinking water.',
                tags: ['Hilltop Fort', 'Trek', 'Ancient Inscriptions']
            },
            {
                id: 's_obra',
                place: 'Obra Dam Lake & Scenic Reservoir',
                category: 'adventure',
                categoryLabel: 'Scenic Views & Waterways',
                icon: '🏞️',
                activity: 'Obra Dam Vast Reservoir Overlook & Eco Trail',
                description: 'Expansive masonry gravity dam across the Rihand river, forming a sprawling water reservoir surrounded by quiet wooded shores and scenic sunset viewpoints.',
                duration: '2 hrs',
                distFromBase: '15 km',
                travelTimeCab: '20 mins',
                travelTimeTrain: '—',
                travelTimeBus: '30 mins',
                cost: 40,
                image: '/sonebhadra/obra-dam/obra-dam-1.jpg',
                images: ['/sonebhadra/obra-dam/obra-dam-1.jpg', '/sonebhadra/obra-dam/obra-dam-2.jpg', '/sonebhadra/obra-dam/obra-dam-3.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Obra Dam Sonbhadra', 'Sonbhadra'),
                coordinates: { lat: 24.4167, lng: 82.9833 },
                insiderTip: 'Very peaceful picnic atmosphere along the tranquil reservoir banks.',
                tags: ['Dam Reservoir', 'Eco Picnic', 'Water View']
            },
            {
                id: 's_vaishnodevi',
                place: 'Maa Vaishnodevi Mandir (Dala)',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🕉️',
                activity: 'Dala Vaishnodevi Hilltop Cave Darshan',
                description: 'Revered mountain cave temple modeled after Jammu’s holy Vaishno Devi shrine, nestled against rugged Vindhyan crags in Dala, complete with sacred cave passage.',
                duration: '1.5 hrs',
                distFromBase: '20 km',
                travelTimeCab: '25 mins',
                travelTimeTrain: '—',
                travelTimeBus: '35 mins',
                cost: 40,
                image: '/sonebhadra/vaishnodevi-dala/vaishnodevi-dala-1.jpg',
                images: ['/sonebhadra/vaishnodevi-dala/vaishnodevi-dala-1.jpg', '/sonebhadra/vaishnodevi-dala/vaishnodevi-dala-2.jpg', '/sonebhadra/vaishnodevi-dala/vaishnodevi-dala-3.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Vaishnodevi Temple Dala Sonbhadra', 'Sonbhadra'),
                coordinates: { lat: 24.5300, lng: 83.0600 },
                insiderTip: 'Climbing up the cave steps offers wide vistas of the Dala quarry hills.',
                tags: ['Cave Temple', 'Vaishno Devi Replica', 'Spiritual Hill']
            },
            {
                id: 's_mangleshwar',
                place: 'Mangleshwar Mahadev Mandir',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🕉️',
                activity: 'Mangleshwar Ancient Shiva Lingam Darshan',
                description: 'Centuries-old stone Shiva temple nestled in tranquil rural surroundings, revered for wish-fulfilling Mahadev worship and annual Shivratri festivities.',
                duration: '1 hr',
                distFromBase: '12 km',
                travelTimeCab: '18 mins',
                travelTimeTrain: '—',
                travelTimeBus: '25 mins',
                cost: 30,
                image: '/sonebhadra/mangleshwar-mahadev/mangleshwar-mahadev-1.jpg',
                images: ['/sonebhadra/mangleshwar-mahadev/mangleshwar-mahadev-1.jpg', '/sonebhadra/mangleshwar-mahadev/mangleshwar-mahadev-2.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Mangleshwar Mahadev Sonbhadra', 'Sonbhadra'),
                coordinates: { lat: 24.6400, lng: 83.0500 },
                insiderTip: 'Known for its peaceful rural setting away from urban commotion.',
                tags: ['Shiva Temple', 'Ancient Lingam', 'Serene Shrine']
            },
            {
                id: 's_sun_eco',
                place: 'Sun Eco Point & Churk Valley',
                category: 'adventure',
                categoryLabel: 'Scenic Views & Waterways',
                icon: '🌄',
                activity: 'Churk Valley Sun Eco Point Sunrise & Escarpment Overlook',
                description: 'Panoramic mountain ridge viewpoint near Churk, looking out across the vast Vindhyan valley gorges, sunrise vistas, and endemic forest flora.',
                duration: '1.5 hrs',
                distFromBase: '14 km',
                travelTimeCab: '20 mins',
                travelTimeTrain: '—',
                travelTimeBus: '30 mins',
                cost: 40,
                image: '/sonebhadra/sun-eco-point/sun-eco-point-1.jpg',
                images: ['/sonebhadra/sun-eco-point/sun-eco-point-1.jpg', '/sonebhadra/sun-eco-point/sun-eco-point-2.jpg', '/sonebhadra/sun-eco-point/sun-eco-point-3.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Sun Eco Point Churk Sonbhadra', 'Sonbhadra'),
                coordinates: { lat: 24.6200, lng: 83.0800 },
                insiderTip: 'Spectacular early morning sunrise views over the mist-covered Churk valley.',
                tags: ['Valley Overlook', 'Sunrise Point', 'Eco Tourism']
            },
            {
                id: 's_dhandharoul',
                place: 'Dhandharoul Dam Waterfall Cascades',
                category: 'waterfalls',
                categoryLabel: 'Waterfalls & Scenic Nature',
                icon: '🌊',
                activity: 'Dhandharoul Dam Spillway Foaming Cascades & Picnic Overlook',
                description: 'Scenic masonry dam surrounded by rolling Vindhya hills where cascading spillway waters create rushing white-water rapids and refreshing pools.',
                duration: '2 hrs',
                distFromBase: '28 km',
                travelTimeCab: '35 mins',
                travelTimeTrain: '—',
                travelTimeBus: '50 mins',
                cost: 50,
                image: '/sonebhadra/dhandharoul-dam/dhandharoul-dam-1.jpg',
                images: ['/sonebhadra/dhandharoul-dam/dhandharoul-dam-1.jpg', '/sonebhadra/dhandharoul-dam/dhandharoul-dam-2.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Dhandharoul Dam Cascades Sonbhadra', 'Sonbhadra'),
                coordinates: { lat: 24.6830, lng: 83.0620 },
                insiderTip: 'Excellent sunset viewpoint over the vast water reservoir.',
                tags: ['Dam Cascades', 'Vindhya Hills', 'Scenic Reservoir']
            },
            {
                id: 's_dongia',
                place: 'Dongia Cascading Stream & Rock Plunge',
                category: 'waterfalls',
                categoryLabel: 'Waterfalls & Scenic Nature',
                icon: '🌊',
                activity: 'Dongia Natural Rock Stream Hike & Waterfall Bath',
                description: 'Hidden ecological gem with cool forest stream cascades sliding over smooth bedrock shelves into natural wading basins.',
                duration: '2 hrs',
                distFromBase: '18 km',
                travelTimeCab: '25 mins',
                travelTimeTrain: '—',
                travelTimeBus: '35 mins',
                cost: 40,
                image: '/sonebhadra/dongia-picnic-spot/dongia-picnic-spot-1.jpg',
                images: ['/sonebhadra/dongia-picnic-spot/dongia-picnic-spot-1.jpg', '/sonebhadra/dongia-picnic-spot/dongia-picnic-spot-2.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Dongia Picnic Spot Stream Sonbhadra', 'Sonbhadra'),
                coordinates: { lat: 24.6500, lng: 83.0800 },
                insiderTip: 'Very quiet and peaceful spot favored by nature lovers.',
                tags: ['Rock Stream', 'Cascades', 'Eco Picnic']
            },
            {
                id: 's_khanta',
                place: 'Khanta Forest Waterfall & Lagoon',
                category: 'waterfalls',
                categoryLabel: 'Waterfalls & Scenic Nature',
                icon: '🌊',
                activity: 'Khanta Forest Cascade Hike & Sandstone Lagoon',
                description: 'Secluded forest waterfall nestled in native sal woods, cascading into a serene rock basin surrounded by untouched wildlife habitat.',
                duration: '2 hrs',
                distFromBase: '32 km',
                travelTimeCab: '40 mins',
                travelTimeTrain: '—',
                travelTimeBus: '55 mins',
                cost: 50,
                image: '/sonebhadra/khanta-picnic-spot/khanta-picnic-spot-1.jpg',
                images: ['/sonebhadra/khanta-picnic-spot/khanta-picnic-spot-1.jpg', '/sonebhadra/khanta-picnic-spot/khanta-picnic-spot-2.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Khanta Waterfall Sonbhadra', 'Sonbhadra'),
                coordinates: { lat: 24.6300, lng: 83.0950 },
                insiderTip: 'Carry binoculars to spot Indian peacocks and paradise flycatchers.',
                tags: ['Secluded Waterfall', 'Sal Forest', 'Bird Watching']
            },
            {
                id: 's_agori',
                place: 'Agori Fort on Sone River Escarpment',
                category: 'heritage',
                categoryLabel: 'Heritage & Ancient Forts',
                icon: '🏰',
                activity: 'Agori Fort Ancient Baland Dynasty River Citadel Exploration',
                description: 'Historic river citadel surrounded on three sides by the Rihand, Bijul, and Sone rivers, containing ancient carvings and stone defensive bastions.',
                duration: '2 hrs',
                distFromBase: '25 km',
                travelTimeCab: '35 mins',
                travelTimeTrain: '—',
                travelTimeBus: '50 mins',
                cost: 50,
                image: '/sonebhadra/agori-fort/agori-fort-1.jpg',
                images: ['/sonebhadra/agori-fort/agori-fort-1.jpg', '/sonebhadra/agori-fort/agori-fort-2.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Agori Fort Sone River Sonbhadra', 'Sonbhadra'),
                coordinates: { lat: 24.5200, lng: 83.0100 },
                insiderTip: 'Hire a wooden boat to view the fort walls rising dramatically above the river waters.',
                tags: ['River Citadel', 'Baland Dynasty', 'Historical Ruins']
            },
            {
                id: 's_jwalamukhi',
                place: 'Jwalamukhi Devi Shaktipeeth Mandir',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🕉️',
                activity: 'Jwalamukhi Shaktipeeth Darshan & Sacred Temple Homa',
                description: 'Ancient hill temple revered as the tongue of Sati, where sacred eternal fires have been worshipped for centuries by pilgrims seeking divine blessings.',
                duration: '1.5 hrs',
                distFromBase: '22 km',
                travelTimeCab: '30 mins',
                travelTimeTrain: '—',
                travelTimeBus: '45 mins',
                cost: 40,
                image: '/sonebhadra/jwalamukhi-temple/jwalamukhi-temple-1.jpg',
                images: ['/sonebhadra/jwalamukhi-temple/jwalamukhi-temple-1.jpg', '/sonebhadra/jwalamukhi-temple/jwalamukhi-temple-2.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Jwalamukhi Temple Sonbhadra', 'Sonbhadra'),
                coordinates: { lat: 24.5900, lng: 83.0400 },
                insiderTip: 'Atmospheric morning arati with continuous sacred chants and bells.',
                tags: ['Shaktipeeth', 'Eternal Flame', 'Sacred Darshan']
            },
            {
                id: 's_renukeshwar',
                place: 'Renukeshwar Mahadev Mandir',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🕉️',
                activity: 'Renukeshwar Shiva Temple Darshan & Lake Vista',
                description: 'Prominent Shiva shrine situated along the scenic shores of the lake in Renukoot, known for its grand entrance gateway, carved shrines, and peaceful lawns.',
                duration: '1.5 hrs',
                distFromBase: '60 km',
                travelTimeCab: '1.1 hrs',
                travelTimeTrain: '—',
                travelTimeBus: '1.5 hrs',
                cost: 40,
                image: '/sonebhadra/renukeshwar-mahadev/renukeshwar-mahadev-1.jpg',
                images: ['/sonebhadra/renukeshwar-mahadev/renukeshwar-mahadev-1.jpg', '/sonebhadra/renukeshwar-mahadev/renukeshwar-mahadev-2.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Renukeshwar Mahadev Temple Sonbhadra', 'Sonbhadra'),
                coordinates: { lat: 24.2100, lng: 83.0200 },
                insiderTip: 'Well-maintained gardens make it a tranquil spiritual sanctuary.',
                tags: ['Shiva Temple', 'Lake Vista', 'Peaceful Grounds']
            }
        ]
    },
    lucknow: {
        name: 'Lucknow',
        tagline: 'City of Nawabs, Grand Imambaras & Awadhi Heritage',
        image: '/lucknow/bara-imambara/bara-imambara-1.jpg',
        images: ['/lucknow/bara-imambara/bara-imambara-1.jpg', '/lucknow/rumi-darwaza/rumi-darwaza-1.jpg', '/lucknow/chota-imambada/chota-imambada-1.jpg', '/lucknow/ambedkar-memorial/ambedkar-memorial-1.jpg'],
        googleImagesUrl: getGoogleImagesUrl('Bara Imambara Rumi Darwaza Lucknow', 'Lucknow'),
        coordinates: { lat: 26.8467, lng: 80.9462 },
        sights: [
            {
                id: 'l_bara_imambara',
                place: 'Bara Imambara & Bhool Bhulaiya',
                category: 'heritage',
                categoryLabel: 'Heritage & Architecture',
                icon: '🕌',
                activity: 'Bara Imambara Hall, Bhool Bhulaiya Labyrinth & Shahi Baoli',
                description: 'Built in 1784 by Nawab Asaf-ud-Daula, renowned for its unsupported arched central hall and famous 1,000-passage labyrinth.',
                duration: '2.5 hrs',
                distFromBase: '4.5 km',
                travelTimeCab: '15 mins',
                travelTimeTrain: '—',
                travelTimeBus: '25 mins',
                cost: 50,
                image: '/lucknow/bara-imambara/bara-imambara-1.jpg',
                images: ['/lucknow/bara-imambara/bara-imambara-1.jpg', '/lucknow/bara-imambara/bara-imambara-2.jpg', '/lucknow/bara-imambara/bara-imambara-3.jpg', '/lucknow/bara-imambara/bara-imambara-4.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Bara Imambara Bhool Bhulaiya', 'Lucknow'),
                coordinates: { lat: 26.8693, lng: 80.9129 },
                insiderTip: 'Hire an authorized guide at the gate for the Bhool Bhulaiya rooftop views.',
                tags: ['Awadhi Heritage', 'Labyrinth', 'Stepwell']
            },
            {
                id: 'l_rumi_darwaza',
                place: 'Rumi Darwaza & Chota Imambada',
                category: 'heritage',
                categoryLabel: 'Heritage & Monuments',
                icon: '🏛️',
                activity: 'Iconic Rumi Gate & Palace of Lights Heritage Walk',
                description: 'Stroll beneath the towering 60-foot signature Rumi Darwaza into the chandelier-filled Chota Imambada complex.',
                duration: '1.5 hrs',
                distFromBase: '5.0 km',
                travelTimeCab: '15 mins',
                travelTimeTrain: '—',
                travelTimeBus: '25 mins',
                cost: 50,
                image: '/lucknow/rumi-darwaza/rumi-darwaza-1.jpg',
                images: ['/lucknow/rumi-darwaza/rumi-darwaza-1.jpg', '/lucknow/chota-imambada/chota-imambada-1.jpg', '/lucknow/chota-imambada/chota-imambada-2.jpg', '/lucknow/rumi-darwaza/rumi-darwaza-2.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Rumi Darwaza Chota Imambada', 'Lucknow'),
                coordinates: { lat: 26.8711, lng: 80.9110 },
                insiderTip: 'Visit near sunset when Rumi Darwaza’s floral chhatri lights up warmly.',
                tags: ['Iconic Gateway', 'Chandeliers', 'Hussainabad']
            },
            {
                id: 'l_residency',
                place: 'The Residency & Hazratganj Walk',
                category: 'heritage',
                categoryLabel: 'Historical Ruins & Culture',
                icon: '🌿',
                activity: '1857 Residency Museum Ruins & Hazratganj Ganjing Trail',
                description: 'Explore tranquil red-brick 1857 heritage lawns followed by a Victorian boulevard stroll through Hazratganj.',
                duration: '2 hrs',
                distFromBase: '2.5 km',
                travelTimeCab: '10 mins',
                travelTimeTrain: '—',
                travelTimeBus: '20 mins',
                cost: 25,
                image: '/lucknow/the-residency/the-residency-1.jpg',
                images: ['/lucknow/the-residency/the-residency-1.jpg', '/lucknow/hazratganj/hazratganj-1.jpg', '/lucknow/la-martiniere-college/la-martiniere-college-1.jpg'],
                googleImagesUrl: getGoogleImagesUrl('The Residency Hazratganj', 'Lucknow'),
                coordinates: { lat: 26.8606, lng: 80.9265 },
                insiderTip: 'Pair Residency ruins with Royal Cafe Basket Chaat on Hazratganj MG Marg.',
                tags: ['1857 Memorial', 'Chikankari', 'Heritage Walk']
            },
            {
                id: 'l_ambedkar',
                place: 'Dr. B. R. Ambedkar Memorial & Gomti Riverfront',
                category: 'ghats_culture',
                categoryLabel: 'Monumental Architecture',
                icon: '✨',
                activity: 'Sunset Sandstone Colonnade & Gomti Riverfront Breeze',
                description: 'Stroll across monumental Chunar-sandstone domes and stone elephant galleries bordering the glowing Gomti Riverfront Park.',
                duration: '1.5 hrs',
                distFromBase: '6.0 km',
                travelTimeCab: '15 mins',
                travelTimeTrain: '—',
                travelTimeBus: '25 mins',
                cost: 20,
                image: '/lucknow/ambedkar-memorial/ambedkar-memorial-1.jpg',
                images: ['/lucknow/ambedkar-memorial/ambedkar-memorial-1.jpg', '/lucknow/gomti-riverfront-park/gomti-riverfront-park-1.jpg', '/lucknow/janeshwar-mishra-park/janeshwar-mishra-park-1.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Ambedkar Memorial Park Lucknow', 'Lucknow'),
                coordinates: { lat: 26.8473, lng: 80.9765 },
                insiderTip: 'Reach around 5:00 PM for twilight sandstone glow and riverfront fountains.',
                tags: ['Pink Sandstone', 'Gomti Riverfront', 'Sunset Vista']
            },
            {
                id: 'l_mankameshwar',
                place: 'Shri Mankameshwar Temple & Sri Ramakrishna Math',
                category: 'spiritual',
                categoryLabel: 'Spiritual & Sacred',
                icon: '🕉️',
                activity: 'Ancient Gomti Riverside Shiva Darshan & Peace Sanctuary',
                description: 'Seek serene blessings at historic Mankameshwar Temple on the Gomti banks and Sri Ramakrishna Math.',
                duration: '1.5 hrs',
                distFromBase: '4.0 km',
                travelTimeCab: '12 mins',
                travelTimeTrain: '—',
                travelTimeBus: '20 mins',
                cost: 0,
                image: '/lucknow/mankameshwar-temple/mankameshwar-temple-3.jpg',
                images: ['/lucknow/mankameshwar-temple/mankameshwar-temple-3.jpg', '/lucknow/ramakrishna-math/ramakrishna-math-1.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Mankameshwar Temple Lucknow', 'Lucknow'),
                coordinates: { lat: 26.8669, lng: 80.9317 },
                insiderTip: 'Morning arati offers tranquil serenity beside the river.',
                tags: ['Shiva Temple', 'Meditation', 'Gomti Banks']
            }
        ]
    },
    ayodhya: {
        name: 'Ayodhya',
        tagline: 'Sacred Dham of Shri Ram, Saryu Ghats & Ancient Heritage',
        image: '/ayodhya/ram-janmabhoomi/ram-janmabhoomi-1.jpg',
        images: ['/ayodhya/ram-janmabhoomi/ram-janmabhoomi-1.jpg', '/ayodhya/hanuman-garhi/hanuman-garhi-2.jpg', '/ayodhya/kanak-bhawan/kanak-bhawan-2.jpg', '/ayodhya/saryu-ghat/saryu-ghat-1.jpg'],
        googleImagesUrl: getGoogleImagesUrl('Shri Ram Janmabhoomi Temple Ayodhya', 'Ayodhya'),
        coordinates: { lat: 26.7957, lng: 82.1944 },
        sights: [
            {
                id: 'ay_ram_mandir',
                place: 'Shree Ram Janmabhoomi Temple',
                category: 'spiritual',
                categoryLabel: 'Supreme Sacred Shrine',
                icon: '🛕',
                activity: 'Shree Ram Janmabhoomi Darshan & Sandstone Mandapas',
                description: 'Monumental three-story Nagara pink-sandstone temple enshrining Shri Ram Lalla at the sacred birthplace of Lord Rama.',
                duration: '2 hrs',
                distFromBase: '2.0 km',
                travelTimeCab: '10 mins',
                travelTimeTrain: '—',
                travelTimeBus: '15 mins',
                cost: 0,
                image: '/ayodhya/ram-janmabhoomi/ram-janmabhoomi-1.jpg',
                images: ['/ayodhya/ram-janmabhoomi/ram-janmabhoomi-1.jpg', '/ayodhya/ram-janmabhoomi/ram-janmabhoomi-2.jpg', '/ayodhya/ram-janmabhoomi/ram-janmabhoomi-3.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Shree Ram Janmabhoomi Temple Ayodhya', 'Ayodhya'),
                coordinates: { lat: 26.7957, lng: 82.1944 },
                insiderTip: 'Leave phones/bags in free Janmabhoomi Path lockers before entering the darshan queue.',
                tags: ['Ram Mandir', 'Nagara Sandstone', 'Birthplace']
            },
            {
                id: 'ay_hanuman_garhi',
                place: 'Shri Hanuman Garhi Mandir & Kanak Bhawan',
                category: 'spiritual',
                categoryLabel: 'Fortress Temple & Palace',
                icon: '🙏',
                activity: 'Hanuman Garhi Hilltop Darshan & Kanak Bhawan Golden Shrine',
                description: 'Ascend 76 steps to seek Lord Hanuman’s blessings before visiting Queen Kaikeyi’s golden-crowned Kanak Bhawan palace shrine.',
                duration: '1.5 hrs',
                distFromBase: '1.8 km',
                travelTimeCab: '8 mins',
                travelTimeTrain: '—',
                travelTimeBus: '15 mins',
                cost: 0,
                image: '/ayodhya/hanuman-garhi/hanuman-garhi-2.jpg',
                images: ['/ayodhya/hanuman-garhi/hanuman-garhi-2.jpg', '/ayodhya/kanak-bhawan/kanak-bhawan-2.jpg', '/ayodhya/dashrath-mahal/dashrath-mahal-1.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Hanuman Garhi Kanak Bhawan Ayodhya', 'Ayodhya'),
                coordinates: { lat: 26.7966, lng: 82.1995 },
                insiderTip: 'Traditional Ayodhya pilgrimage visits Hanuman Garhi prior to Ram Janmabhoomi.',
                tags: ['Hanuman Garhi', 'Kanak Bhawan', 'Dashrath Mahal']
            },
            {
                id: 'ay_saryu_ghat',
                place: 'Saryu Ghat & Ram Ki Paidi',
                category: 'ghats_culture',
                categoryLabel: 'Sacred Riverfront',
                icon: '🪔',
                activity: 'Evening Saryu Aarti, Ram Ki Paidi Canal Pools & Deepotsav Steps',
                description: 'Witness luminous dusk aartis along the peaceful stepped ghats of the Saryu River flanked by Nageshwar Nath Mandir.',
                duration: '1.5 hrs',
                distFromBase: '3.0 km',
                travelTimeCab: '10 mins',
                travelTimeTrain: '—',
                travelTimeBus: '15 mins',
                cost: 0,
                image: '/ayodhya/saryu-ghat/saryu-ghat-1.jpg',
                images: ['/ayodhya/saryu-ghat/saryu-ghat-1.jpg', '/ayodhya/nageshwar-nath-mandir/nageshwar-nath-mandir-1.jpg', '/ayodhya/ram-katha-park/ram-katha-park-1.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Saryu Ghat Ram Ki Paidi Ayodhya', 'Ayodhya'),
                coordinates: { lat: 26.8077, lng: 82.2036 },
                insiderTip: 'Arrive around 5:30 PM to see Ram Ki Paidi stone bridges glow warmly at sunset.',
                tags: ['Saryu Aarti', 'Ram Ki Paidi', 'Nageshwar Nath']
            },
            {
                id: 'ay_guptar_gulab',
                place: 'Guptar Ghat, Mani Parvat & Gulab Bari',
                category: 'heritage',
                categoryLabel: 'River & Royal Heritage',
                icon: '🏰',
                activity: 'Serene Guptar Ghat Bend & Historical Gulab Bari Gardens',
                description: 'Explore peaceful riverside ghats revered in Ramayana lore along with Awadhi rose-garden heritage at Imambada Gulab Bari.',
                duration: '2 hrs',
                distFromBase: '6.5 km',
                travelTimeCab: '20 mins',
                travelTimeTrain: '—',
                travelTimeBus: '30 mins',
                cost: 20,
                image: '/ayodhya/guptar-ghat/guptar-ghat-4.jpg',
                images: ['/ayodhya/guptar-ghat/guptar-ghat-4.jpg', '/ayodhya/gulab-bari/gulab-bari-1.jpg', '/ayodhya/mani-parvat/mani-parvat-1.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Guptar Ghat Gulab Bari Ayodhya', 'Ayodhya'),
                coordinates: { lat: 26.7852, lng: 82.1190 },
                insiderTip: 'Perfect peaceful afternoon circuit away from main temple lane crowds.',
                tags: ['Guptar Ghat', 'Gulab Bari', 'Mani Parvat']
            }
        ]
    },
    mathura: {
        name: 'Mathura & Vrindavan',
        tagline: 'Sacred Birthplace of Lord Krishna, Marble Temples & Yamuna Ghats',
        image: '/mathura/prem-mandir/prem-mandir-1.jpg',
        images: ['/mathura/prem-mandir/prem-mandir-1.jpg', '/mathura/krishna-janmasthan/krishna-janmasthan-1.jpg', '/mathura/banke-bihari-mandir/banke-bihari-mandir-2.jpg', '/mathura/vishram-ghat/vishram-ghat-1.jpg'],
        googleImagesUrl: getGoogleImagesUrl('Prem Mandir Krishna Janmasthan Mathura', 'Mathura'),
        coordinates: { lat: 27.4924, lng: 77.6737 },
        sights: [
            {
                id: 'mt_janmasthan',
                place: 'Shri Krishna Janmasthan & Dwarkadhish Temple',
                category: 'spiritual',
                categoryLabel: 'Sacred Birthplace',
                icon: '🦚',
                activity: 'Garbha Griha Prison Sanctum, Bhagavata Bhawan & Dwarkadhish',
                description: 'Begin your Braj pilgrimage at Lord Krishna’s holy birthplace before exploring the ornate Rajasthani haveli carvings of Dwarkadhish Temple.',
                duration: '2.5 hrs',
                distFromBase: '2.0 km',
                travelTimeCab: '12 mins',
                travelTimeTrain: '—',
                travelTimeBus: '20 mins',
                cost: 0,
                image: '/mathura/krishna-janmasthan/krishna-janmasthan-1.jpg',
                images: ['/mathura/krishna-janmasthan/krishna-janmasthan-1.jpg', '/mathura/dwarkadhish-temple/dwarkadhish-temple-2.png', '/mathura/kans-quila/kans-quila-2.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Shri Krishna Janmasthan Mathura', 'Mathura'),
                coordinates: { lat: 27.5048, lng: 77.6696 },
                insiderTip: 'Store phones and leather belts in the official gate lockers outside Janmasthan prior to queuing.',
                tags: ['Janmasthan', 'Dwarkadhish', 'Kans Quila']
            },
            {
                id: 'mt_prem_mandir',
                place: 'Prem Mandir & ISKCON Vrindavan',
                category: 'spiritual',
                categoryLabel: 'White Marble Shrines',
                icon: '🏛️',
                activity: 'Evening Illuminated Prem Mandir & ISKCON Hare Krishna Kirtan',
                description: 'Experience blissful devotional kirtan at Raman Reti’s marble ISKCON temple followed by Prem Mandir’s illuminated Krishna Leela gardens.',
                duration: '2.5 hrs',
                distFromBase: '11 km',
                travelTimeCab: '25 mins',
                travelTimeTrain: '—',
                travelTimeBus: '35 mins',
                cost: 0,
                image: '/mathura/prem-mandir/prem-mandir-1.jpg',
                images: ['/mathura/prem-mandir/prem-mandir-1.jpg', '/mathura/iskcon-vrindavan/iskcon-vrindavan-2.jpg', '/mathura/prem-mandir/prem-mandir-2.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Prem Mandir ISKCON Vrindavan', 'Vrindavan'),
                coordinates: { lat: 27.5719, lng: 77.6725 },
                insiderTip: 'Stay at Prem Mandir until 7:00 PM to enjoy the shifting rainbow marble illumination and water show.',
                tags: ['Italian Marble', 'ISKCON Kirtan', 'Light Show']
            },
            {
                id: 'mt_banke_bihari',
                place: 'Banke Bihari Mandir, Nidhivan & Radha Raman',
                category: 'spiritual',
                categoryLabel: 'Ancient Braj Kunjs',
                icon: '🙏',
                activity: 'Sacred Jhanki Darshan & Mystic Tulsi Grove Trail',
                description: 'Seek joyful blessings in the heart of old Vrindavan spanning Banke Bihari, ancient Radha Raman Lal, and mystical Nidhivan.',
                duration: '2 hrs',
                distFromBase: '12 km',
                travelTimeCab: '25 mins',
                travelTimeTrain: '—',
                travelTimeBus: '35 mins',
                cost: 0,
                image: '/mathura/banke-bihari-mandir/banke-bihari-mandir-2.jpg',
                images: ['/mathura/banke-bihari-mandir/banke-bihari-mandir-2.jpg', '/mathura/nidhivan-vrindavan/nidhivan-vrindavan-2.jpg', '/mathura/radha-raman-temple/radha-raman-temple-1.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Banke Bihari Nidhivan Vrindavan', 'Vrindavan'),
                coordinates: { lat: 27.5801, lng: 77.6901 },
                insiderTip: 'Tuck away eyeglasses safely in Vrindavan narrow lanes; Nidhivan gates close strictly before dark.',
                tags: ['Banke Bihari', 'Nidhivan', 'Radha Raman']
            },
            {
                id: 'mt_vishram_kusum',
                place: 'Vishram Ghat & Kusum Sarovar (Govardhan)',
                category: 'heritage',
                categoryLabel: 'Ghats & Sandstone Kunds',
                icon: '🪔',
                activity: 'Kusum Sarovar Jat Chhatris & Dusk Yamuna Aarti at Vishram Ghat',
                description: 'Marvel at mirror-still royal sandstone pavilions along Govardhan hill and conclude with floating oil lamps on the Yamuna.',
                duration: '2.5 hrs',
                distFromBase: '20 km',
                travelTimeCab: '35 mins',
                travelTimeTrain: '—',
                travelTimeBus: '50 mins',
                cost: 0,
                image: '/mathura/kusum-sarovar/kusum-sarovar-1.jpg',
                images: ['/mathura/kusum-sarovar/kusum-sarovar-1.jpg', '/mathura/vishram-ghat/vishram-ghat-1.jpg', '/mathura/radha-rani-barsana/radha-rani-barsana-1.jpg'],
                googleImagesUrl: getGoogleImagesUrl('Kusum Sarovar Vishram Ghat', 'Mathura'),
                coordinates: { lat: 27.5150, lng: 77.4795 },
                insiderTip: 'Reach Kusum Sarovar in afternoon sunlight and return to Vishram Ghat right before sunset aarti.',
                tags: ['Vishram Ghat', 'Kusum Sarovar', 'Yamuna Aarti']
            }
        ]
    }
};

export function isAttractionInterestMatch(category, userInterests = ['spiritual']) {
    if (!userInterests || userInterests.length === 0 || userInterests.includes('all')) return true;
    return userInterests.some((choice) => {
        if (choice === 'waterfalls') return category === 'waterfalls';
        if (choice === 'spiritual') return category === 'spiritual' || category === 'ghats_culture';
        if (choice === 'heritage' || choice === 'forts') return category === 'heritage';
        if (choice === 'forests_fossils') return category === 'forests_fossils';
        if (choice === 'adventure') return category === 'adventure';
        return category === choice;
    });
}

/**
 * Returns activities for a given city prioritized and tagged by the user's selected preferences.
 */
export const getCuratedActivitiesForCity = (cityId, userSelectedLandscapes = []) => {
    const city = UP_CITIES.find((c) => c.id === cityId);
    if (!city || !city.activities) return [];

    return city.activities
        .map((act) => {
            const isMatched = userSelectedLandscapes.includes(act.category);
            return {
                ...act,
                isUserPreferenceMatch: isMatched,
                matchBadge: isMatched ? `🌟 Matches your ${act.categoryLabel} preference` : null
            };
        })
        .sort((a, b) => (b.isUserPreferenceMatch ? 1 : 0) - (a.isUserPreferenceMatch ? 1 : 0) || String(a.id).localeCompare(String(b.id)));
};

/**
 * Computes the 5-Factor Weighted Score for each of the 4 Eastern UP cities deterministically.
 */
export const evaluateUPDestinations = (rawFormData = {}) => {
    const formData = normalizeTripInputs(rawFormData);
    const selectedInterests = formData.landscapes || ['spiritual'];
    const budgetTier = formData.budgetTier || 'moderate';
    const transportType = formData.transport || 'cab';
    const tripDays = Number(formData.days) || 3;
    const pickupLoc = (formData.pickupLocation || '').toLowerCase().trim();

    return UP_CITIES.map((city) => {
        let interestScore = 80;
        if (selectedInterests && selectedInterests.length > 0) {
            const scores = selectedInterests.map((intId) => (
                city.affinities[intId] !== undefined ? city.affinities[intId] : 40
            ));
            const avg = scores.reduce((sum, val) => sum + val, 0) / scores.length;
            const maxVal = Math.max(...scores);
            const bonus = maxVal >= 95 ? 3 : (maxVal >= 90 ? 2 : 0);
            interestScore = Math.min(100, Math.round(avg + bonus));
        }

        const budgetScore = city.budgetFit[budgetTier] || 85;

        let distanceScore = 80;
        if (pickupLoc.includes('varanasi') || pickupLoc.includes('banaras') || pickupLoc.includes('kashi')) {
            if (city.id === 'banaras') distanceScore = 100;
            else if (city.id === 'mirzapur') distanceScore = 86;
            else if (city.id === 'allahabad') distanceScore = 78;
            else if (city.id === 'sonbhadra') distanceScore = 70;
        } else if (pickupLoc.includes('allahabad') || pickupLoc.includes('prayagraj')) {
            if (city.id === 'allahabad') distanceScore = 100;
            else if (city.id === 'mirzapur') distanceScore = 86;
            else if (city.id === 'banaras') distanceScore = 78;
            else if (city.id === 'sonbhadra') distanceScore = 68;
        } else if (pickupLoc.includes('mirzapur')) {
            if (city.id === 'mirzapur') distanceScore = 100;
            else if (city.id === 'banaras') distanceScore = 88;
            else if (city.id === 'sonbhadra') distanceScore = 84;
            else if (city.id === 'allahabad') distanceScore = 78;
        } else if (pickupLoc.includes('sonbhadra') || pickupLoc.includes('sonebhadra') || pickupLoc.includes('robertsganj')) {
            if (city.id === 'sonbhadra') distanceScore = 100;
            else if (city.id === 'mirzapur') distanceScore = 88;
            else if (city.id === 'banaras') distanceScore = 76;
            else if (city.id === 'allahabad') distanceScore = 68;
        } else if (pickupLoc.includes('lucknow')) {
            if (city.id === 'allahabad') distanceScore = 96;
            else if (city.id === 'banaras') distanceScore = 88;
            else if (city.id === 'mirzapur') distanceScore = 80;
            else if (city.id === 'sonbhadra') distanceScore = 70;
        } else if (pickupLoc.includes('delhi')) {
            if (city.id === 'allahabad') distanceScore = 92;
            else if (city.id === 'banaras') distanceScore = 90;
            else if (city.id === 'mirzapur') distanceScore = 82;
            else if (city.id === 'sonbhadra') distanceScore = 74;
        } else {
            if (city.id === 'banaras') distanceScore = 96;
            else if (city.id === 'mirzapur') distanceScore = 86;
            else if (city.id === 'allahabad') distanceScore = 80;
            else if (city.id === 'sonbhadra') distanceScore = 72;
        }

        let durationScore = 85;
        const [minDays, maxDays] = city.idealDaysRange;
        if (tripDays >= minDays && tripDays <= maxDays) durationScore = 96;
        else if (tripDays < minDays) durationScore = 75;
        else durationScore = 92;

        const transportScore = city.transportFit[transportType] || 90;

        const weightedInterest = interestScore * 0.35;
        const weightedBudget = budgetScore * 0.20;
        const weightedDistance = distanceScore * 0.25;
        const weightedDuration = durationScore * 0.10;
        const weightedTransport = transportScore * 0.10;

        const finalScore = Math.round(
            weightedInterest + weightedBudget + weightedDistance + weightedDuration + weightedTransport
        );

        const reasons = [];
        if (interestScore >= 85) reasons.push(`Top interest synergy (${interestScore}%) with selected sights`);
        else if (interestScore >= 75) reasons.push(`Strong interest match (${interestScore}%)`);
        if (budgetScore >= 90) reasons.push(`Ideal fit for ${budgetTier.charAt(0).toUpperCase() + budgetTier.slice(1)} budget`);
        if (distanceScore >= 90) reasons.push(`Direct seamless access from ${formData.pickupLocation || 'starting point'}`);
        else if (distanceScore >= 82) reasons.push('Convenient transit connection');
        if (durationScore >= 90) reasons.push(`Optimal for ${tripDays}-day duration`);

        const curatedActivities = getCuratedActivitiesForCity(city.id, selectedInterests);

        return {
            ...city,
            curatedActivities,
            scores: {
                interest: interestScore,
                budget: budgetScore,
                distance: distanceScore,
                duration: durationScore,
                transport: transportScore,
                final: finalScore
            },
            weightedBreakdown: {
                interest: Number(weightedInterest.toFixed(1)),
                budget: Number(weightedBudget.toFixed(1)),
                distance: Number(weightedDistance.toFixed(1)),
                duration: Number(weightedDuration.toFixed(1)),
                transport: Number(weightedTransport.toFixed(1))
            },
            matchReasons: reasons.slice(0, 3)
        };
    }).sort((a, b) => (
        b.scores.final - a.scores.final ||
        b.scores.interest - a.scores.interest ||
        b.scores.distance - a.scores.distance ||
        String(a.id).localeCompare(String(b.id))
    ));
};

function getCuratedMatchBonus(cityId, sight, landscapes) {
    const curatedList = getCuratedActivitiesForCity(cityId, landscapes);
    if (curatedList.length === 0) return 0;

    const sightId = String(sight.id || '').toLowerCase();

    // Alias mapping between DESTINATION_MASTER sight IDs and UP_CITIES curated activity IDs
    const aliasToCuratedId = {
        m_lakhaniya: 'm_sirsi',
        b_silk: 'b_food_trail'
    };

    // UP_CITIES 'm_sirsi' ("Lakhaniya Dari & Sirsi Waterfalls") represents flagship m_lakhaniya first
    if (sightId === 'm_sirsi') {
        const sirsiCurated = curatedList.find((c) => String(c.id || '').toLowerCase() === 'm_sirsi');
        return sirsiCurated?.isUserPreferenceMatch ? 8 : 0;
    }

    const aliasedId = aliasToCuratedId[sightId];
    if (aliasedId) {
        const aliasedCurated = curatedList.find((c) => String(c.id || '').toLowerCase() === aliasedId);
        if (aliasedCurated?.isUserPreferenceMatch) return 24;
    }

    const exactCurated = curatedList.find((c) => String(c.id || '').toLowerCase() === sightId);
    if (exactCurated) {
        if (exactCurated.isUserPreferenceMatch) return 24;
        return 0;
    }

    return 0;
}

function getActivityMultiplier(budgetTier) {
    if (budgetTier === 'luxury') return 1.6;
    if (budgetTier === 'budget') return 0.9;
    return 1.1;
}

function buildAttractionReason({
    isThemeMatch,
    categoryLabel,
    approxKm,
    approxTravelMinutes,
    originLabel,
    fitsTimeBudget,
    isDirectSelectedPlace
}) {
    const parts = [];
    if (isDirectSelectedPlace) {
        parts.push('Selected anchor landmark');
    } else if (isThemeMatch) {
        parts.push(`Matches ${categoryLabel || 'selected theme'}`);
    } else {
        parts.push(`Top ${categoryLabel || 'local'} highlight`);
    }

    if (approxKm < 0.25) {
        parts.push(`At ${originLabel || 'starting point'}`);
    } else {
        parts.push(`~${approxKm.toFixed(1)} km (~${approxTravelMinutes} mins) from ${originLabel || 'previous stop'}`);
    }

    if (fitsTimeBudget === false) {
        parts.push('Exceeds remaining daily curfew window');
    }
    return parts.join(' • ');
}

/**
 * Ranks attraction candidates for a specific itinerary slot by theme match, curated priority,
 * and travel effort (distance + transit minutes) from pickupCoordinates or prevStopCoordinates.
 */
export function rankAttractionsForSlot({
    cityId,
    candidates = null,
    landscapes = ['spiritual'],
    prevStopCoordinates = null,
    pickupCoordinates = null,
    originLabel = null,
    transportType = 'cab',
    selectedPlace = null,
    slotIndex = 0,
    remainingMinutes = null,
    budgetTier = 'moderate',
    travelers = 2
} = {}) {
    const city = DESTINATION_MASTER[cityId];
    const pool = Array.isArray(candidates) ? candidates : (city?.sights || []);
    const refCoords = prevStopCoordinates || pickupCoordinates || city?.coordinates || PICKUP_HUB_COORDS.banaras;
    const resolvedOriginLabel = originLabel || (prevStopCoordinates && slotIndex > 0 ? 'previous stop' : 'pickup point');
    const normalizedThemes = normalizeLandscapes(landscapes);
    const normalizedBudget = normalizeBudgetTier(budgetTier);
    const normalizedTransport = normalizeTransport(transportType);
    const pax = Math.max(1, Number(travelers) || 2);
    const actMult = getActivityMultiplier(normalizedBudget);

    const targetPlaceNorm = selectedPlace?.name ? String(selectedPlace.name).toLowerCase().trim() : '';
    const targetKeywords = targetPlaceNorm ? targetPlaceNorm.split(/[\s,&()]+/).filter((w) => w.length > 3) : [];

    const ranked = pool.map((raw) => {
        const sight = raw.candidate || raw;
        const isThemeMatch = isAttractionInterestMatch(sight.category, normalizedThemes);
        const curatedBonus = getCuratedMatchBonus(cityId, sight, normalizedThemes);
        const rawKm = refCoords && sight.coordinates ? haversineKm(refCoords, sight.coordinates) : 0;
        const approxKm = Number(rawKm.toFixed(1));
        const approxTravelMinutes = approxKm < 0.25 ? 0 : estimateSegmentTravelMinutes(approxKm, normalizedTransport);
        const estimatedDuration = sight.estimatedDuration || sight.duration || '1.5 hrs';
        const durationMinutes = parseDurationMinutes(estimatedDuration);

        const isDirectSelectedPlace = Boolean(
            targetPlaceNorm && (
                String(sight.place || '').toLowerCase().includes(targetPlaceNorm) ||
                targetPlaceNorm.includes(String(sight.place || '').toLowerCase()) ||
                targetKeywords.some((k) => String(sight.place || '').toLowerCase().includes(k))
            )
        );

        const fitsTimeBudget = remainingMinutes == null
            ? true
            : (approxTravelMinutes + durationMinutes) <= remainingMinutes;

        const themeScore = isThemeMatch ? 60 : 12;
        const travelPenalty = approxKm * 0.45 + approxTravelMinutes * 0.12;
        const selectedBoost = isDirectSelectedPlace ? 1000 : 0;
        const score = Number((selectedBoost + themeScore + curatedBonus - travelPenalty).toFixed(2));

        const baseCost = Number(sight.cost);
        const estimatedCost = typeof sight.estimatedCost === 'number' && sight.cost === undefined
            ? sight.estimatedCost
            : Math.round((Number.isFinite(baseCost) ? baseCost : 0) * actMult * pax);

        const reason = buildAttractionReason({
            isThemeMatch,
            categoryLabel: sight.categoryLabel,
            approxKm,
            approxTravelMinutes,
            originLabel: resolvedOriginLabel,
            fitsTimeBudget,
            isDirectSelectedPlace
        });

        return {
            ...sight,
            estimatedDuration,
            durationMinutes,
            estimatedCost,
            isUserPreferenceMatch: isThemeMatch,
            approxDistanceFromPrevKm: approxKm,
            approxTravelMinutes,
            fitsTimeBudget,
            score,
            reason
        };
    }).sort((a, b) => (
        b.score - a.score ||
        a.approxTravelMinutes - b.approxTravelMinutes ||
        a.approxDistanceFromPrevKm - b.approxDistanceFromPrevKm ||
        String(a.id).localeCompare(String(b.id))
    ));

    const recommended = ranked[0] || null;
    return {
        cityId,
        recommended,
        alternatives: ranked.slice(1, 3),
        candidates: ranked,
        reason: recommended ? recommended.reason : 'No attractions available for this district.'
    };
}

/**
 * Fits sightseeing attractions into a single day's available time window (e.g. 08:30 AM – 07:30 PM,
 * or after intercity transit, reserving buffers for lunch and overnight check-in) without overflowing curfew.
 */
export function fitDailyAttractions({
    cityId,
    availableAttractions = null,
    landscapes = ['spiritual'],
    isTransitDay = false,
    transitMinutes = 0,
    transitEndCoords = null,
    pickupCoordinates = null,
    transportType = 'cab',
    budgetTier = 'moderate',
    travelers = 2,
    hasLunch = true,
    hasStay = false,
    lunchBufferMinutes = 75,
    stayBufferMinutes = 20,
    dayStartMinutes = null,
    dayCurfewMinutes = 1170, // 07:30 PM
    maxStops = null,
    selectedPlace = null,
    originLabel = null
} = {}) {
    const city = DESTINATION_MASTER[cityId];
    const basePool = Array.isArray(availableAttractions) ? [...availableAttractions] : [...(city?.sights || [])];
    const startMins = dayStartMinutes != null
        ? dayStartMinutes
        : (isTransitDay ? 480 + (Number(transitMinutes) || 0) : 510);
    const stopLimit = maxStops != null ? maxStops : (isTransitDay ? 2 : 3);
    const effectiveCurfew = dayCurfewMinutes - (hasStay ? stayBufferMinutes : 0);

    let cursorMins = startMins;
    let prevCoords = isTransitDay
        ? (transitEndCoords || city?.coordinates || pickupCoordinates)
        : (pickupCoordinates || city?.coordinates);
    let currentOriginLabel = originLabel || (
        isTransitDay
            ? `${(city?.name || cityId).split(' ')[0]} arrival hub`
            : 'pickup point'
    );

    let remaining = [...basePool];
    const selectedStops = [];
    const slotMetas = [];

    for (let slotIdx = 0; slotIdx < stopLimit; slotIdx++) {
        if (remaining.length === 0) break;

        // Reserve lunch buffer before curfew if lunch has not occurred yet
        const lunchReserve = (hasLunch && slotIdx === 0) ? lunchBufferMinutes : 0;
        const availableBudget = effectiveCurfew - cursorMins - lunchReserve;
        if (availableBudget <= 30) break;

        const slotRanking = rankAttractionsForSlot({
            cityId,
            candidates: remaining,
            landscapes,
            prevStopCoordinates: prevCoords,
            pickupCoordinates,
            originLabel: currentOriginLabel,
            transportType,
            selectedPlace: slotIdx === 0 ? selectedPlace : null,
            slotIndex: slotIdx,
            remainingMinutes: availableBudget,
            budgetTier,
            travelers
        });

        const fitting = slotRanking.candidates.filter((c) => c.fitsTimeBudget);
        const chosen = fitting[0] || (slotIdx === 0 ? slotRanking.recommended : null);
        if (!chosen) break;

        const fittingAlternatives = fitting.filter((c) => c.id !== chosen.id).slice(0, 2);
        const fallbackAlternatives = fittingAlternatives.length > 0
            ? fittingAlternatives
            : slotRanking.candidates.filter((c) => c.id !== chosen.id).slice(0, 2);

        const stopMeta = {
            recommended: chosen,
            alternatives: fallbackAlternatives,
            candidates: slotRanking.candidates,
            reason: chosen.reason
        };

        selectedStops.push({
            ...chosen,
            recommendationReason: chosen.reason,
            recommendationMeta: stopMeta,
            alternativeStops: fallbackAlternatives.map((alt) => ({
                id: alt.id,
                place: alt.place,
                category: alt.category,
                categoryLabel: alt.categoryLabel,
                estimatedDuration: alt.estimatedDuration,
                estimatedCost: alt.estimatedCost,
                approxDistanceFromPrevKm: alt.approxDistanceFromPrevKm,
                approxTravelMinutes: alt.approxTravelMinutes,
                reason: alt.reason,
                candidate: alt
            }))
        });
        slotMetas.push(stopMeta);

        cursorMins += chosen.approxTravelMinutes + chosen.durationMinutes;
        if (hasLunch && slotIdx === 0) {
            cursorMins = Math.max(cursorMins, 720) + lunchBufferMinutes;
        }

        prevCoords = chosen.coordinates || prevCoords;
        currentOriginLabel = chosen.place || 'previous stop';
        remaining = remaining.filter((item) => item.id !== chosen.id);
    }

    const dayCandidatesRanking = rankAttractionsForSlot({
        cityId,
        candidates: basePool,
        landscapes,
        prevStopCoordinates: isTransitDay ? (transitEndCoords || city?.coordinates) : (pickupCoordinates || city?.coordinates),
        pickupCoordinates,
        originLabel: isTransitDay ? `${(city?.name || cityId).split(' ')[0]} arrival hub` : 'pickup point',
        transportType,
        selectedPlace,
        slotIndex: 0,
        budgetTier,
        travelers
    });

    const selectedIds = new Set(selectedStops.map((s) => s.id));
    const dayAlternatives = dayCandidatesRanking.candidates
        .filter((c) => !selectedIds.has(c.id))
        .slice(0, 2);

    const dayReason = selectedStops.length > 0
        ? `Curated ${selectedStops.length} ${selectedStops.length === 1 ? 'stop' : 'stops'} (${formatDurationLabel(selectedStops.reduce((s, a) => s + a.durationMinutes, 0))} sightseeing) within daily window`
        : 'No sightseeing stops fitted within remaining daily schedule';

    const dayMeta = {
        recommended: selectedStops[0] || null,
        alternatives: dayAlternatives,
        candidates: dayCandidatesRanking.candidates,
        reason: dayReason
    };

    return {
        stops: selectedStops,
        slotMetas,
        recommendationMeta: dayMeta,
        totalSightseeingMinutes: selectedStops.reduce((sum, s) => sum + s.durationMinutes, 0),
        estimatedEndMinutes: cursorMins
    };
}

function resolveKitchenMetadata(rest) {
    const tagsLower = (rest?.foodTags || []).map((t) => String(t).toLowerCase().trim());
    const hasNonVegOrMixed = tagsLower.includes('non-veg') || tagsLower.includes('veg options available') || rest?.kitchenType === 'Veg Options Available';
    const isPureVegKitchen = rest?.isPureVegKitchen === false || hasNonVegOrMixed
        ? false
        : (rest?.isPureVegKitchen === true || tagsLower.includes('pure veg'));
    const kitchenType = rest?.kitchenType || (isPureVegKitchen ? 'Pure Veg Kitchen' : 'Veg Options Available');
    return { isPureVegKitchen, kitchenType, tagsLower };
}

function buildRestaurantReason(rest, { isExcluded, exclusionReason, budgetLabel }) {
    const kitchenLabel = rest.isPureVegKitchen ? 'Pure Veg Kitchen' : 'Veg Options Available (Mixed Kitchen)';
    const hoursDesc = rest.hoursStatus === 'unverified'
        ? 'Hours not verified'
        : rest.hoursStatus === 'open'
            ? `Open for ${rest.plannedMealSlot}`
            : rest.hoursExclusionReason || 'Closed at planned lunch';
    const detourPart = `~${rest.approxDetourKm} km detour`;
    const pricePart = `₹${rest.estimatedCostPerPerson}/person (${budgetLabel})`;

    if (isExcluded) {
        return `Excluded: ${exclusionReason} · ${kitchenLabel} · ${detourPart} · ₹${rest.estimatedCostPerPerson}/person`;
    }
    return `${kitchenLabel} · ${hoursDesc} · ${detourPart} · ${pricePart}`;
}

export function rankRestaurantsForDay({
    cityId,
    foodPreference = 'Any',
    budgetTier = 'moderate',
    budget = null,
    prevStopEndMinutes = null,
    prevStopCoords = null,
    plannedLunchMinutes = 780,
    prevCoords = null,
    nextCoords = null,
    transportType = 'cab'
} = {}) {
    const normalizedPref = normalizeFoodPreference(foodPreference);
    const normalizedBudget = normalizeBudgetTier(budget ?? budgetTier ?? 'moderate');
    const districtList = getRestaurantsForDistrict(cityId);
    const originCoords = prevStopCoords || prevCoords;
    const referenceLunchMinutes = prevStopEndMinutes != null ? prevStopEndMinutes : plannedLunchMinutes;

    if (districtList.length === 0) {
        return {
            status: 'no_district_data',
            district: cityId,
            requestedPreference: normalizedPref,
            budgetTier: normalizedBudget,
            plannedLunchMinutes: referenceLunchMinutes,
            prevStopEndMinutes,
            recommended: null,
            alternatives: [],
            matchingCandidates: [],
            broadenedCandidates: [],
            allDistrictCandidates: [],
            noMatchMessage: `No curated restaurant listings are available for ${cityId} in this release.`
        };
    }

    const tierOrder = { budget: 0, moderate: 1, luxury: 2 };
    const baseLegKm = originCoords && nextCoords ? haversineKm(originCoords, nextCoords) : 0;

    const enriched = districtList.map((rest) => {
        const { isPureVegKitchen, kitchenType, tagsLower } = resolveKitchenMetadata(rest);

        let matchesPreference = true;
        if (normalizedPref === 'Pure Veg') {
            matchesPreference = isPureVegKitchen && tagsLower.includes('pure veg');
        } else if (normalizedPref === 'Jain') {
            matchesPreference = isPureVegKitchen && tagsLower.includes('jain');
        } else if (normalizedPref === 'Non-Veg') {
            matchesPreference = tagsLower.includes('non-veg');
        }

        const windowEval = evaluateRestaurantLunchWindow(rest, {
            prevStopEndMinutes,
            prevStopCoords: originCoords,
            transportType,
            mealDurationMinutes: 60,
            plannedLunchMinutes
        });

        const distFromPrev = originCoords ? haversineKm(originCoords, rest.coordinates) : 0;
        const distToNext = nextCoords ? haversineKm(rest.coordinates, nextCoords) : distFromPrev;
        const detourKm = originCoords && nextCoords
            ? Math.max(0, distFromPrev + distToNext - baseLegKm)
            : distFromPrev;
        const approxDetourKm = Number(detourKm.toFixed(1));

        const restTierIdx = tierOrder[normalizeBudgetTier(rest.priceTier)] ?? 1;
        const matchesBudgetTier = normalizeBudgetTier(rest.priceTier) === normalizedBudget;
        const costPerPerson = Number(rest.estimatedCostPerPerson) || 250;

        const openPenalty = windowEval.isOpenAtLunch === true ? 0 : windowEval.isOpenAtLunch === null ? 6 : 1000;
        let tierPenalty = 0;
        let costWeight = 0;
        let travelWeight = 0;

        if (normalizedBudget === 'budget') {
            tierPenalty = restTierIdx === 0 ? 0 : restTierIdx === 1 ? 22 : 45;
            costWeight = costPerPerson * 0.08;
            travelWeight = detourKm * 1.4 + distFromPrev * 0.15;
        } else if (normalizedBudget === 'luxury') {
            tierPenalty = restTierIdx === 2 ? 0 : restTierIdx === 1 ? 20 : 42;
            costWeight = -Math.min(650, costPerPerson) * 0.015;
            travelWeight = detourKm * 1.2 + distFromPrev * 0.1;
        } else {
            tierPenalty = restTierIdx === 1 ? 0 : 14;
            costWeight = Math.abs(costPerPerson - 300) * 0.02;
            travelWeight = detourKm * 1.8 + distFromPrev * 0.2;
        }

        const score = Number((openPenalty + tierPenalty + costWeight + travelWeight).toFixed(3));

        const exclusionReasons = [];
        if (!matchesPreference) {
            if (normalizedPref === 'Pure Veg' && !isPureVegKitchen) {
                exclusionReasons.push('Mixed kitchen (Veg Options Available — Non-Veg also served; not Pure Veg Kitchen)');
            } else if (normalizedPref === 'Jain') {
                exclusionReasons.push('Does not offer dedicated Jain (no onion-garlic) menu');
            } else if (normalizedPref === 'Non-Veg') {
                exclusionReasons.push('Pure Veg Kitchen only (no Non-Veg dishes)');
            } else {
                exclusionReasons.push(`Does not match ${normalizedPref} preference`);
            }
        }
        if (windowEval.isOpenAtLunch === false && windowEval.hoursExclusionReason) {
            exclusionReasons.push(windowEval.hoursExclusionReason);
        }
        const exclusionReason = exclusionReasons.length > 0 ? exclusionReasons.join(' · ') : null;
        const budgetLabel = matchesBudgetTier ? `${normalizedBudget} tier fit` : `${rest.priceTier || 'standard'} tier`;

        const candidate = {
            ...rest,
            kitchenType,
            isPureVegKitchen,
            matchesPreference,
            matchesBudgetTier,
            isOpenAtLunch: windowEval.isOpenAtLunch,
            hoursStatus: windowEval.hoursStatus,
            hoursLabel: windowEval.hoursLabel,
            hoursExplanation: windowEval.hoursExplanation,
            hoursExclusionReason: windowEval.hoursExclusionReason,
            approxDistanceFromPrevKm: windowEval.approxDistanceFromPrevKm,
            approxDetourKm,
            approxTravelMinutes: windowEval.approxTravelMinutes,
            expectedArrivalMinutes: windowEval.expectedArrivalMinutes,
            expectedEndMinutes: windowEval.expectedEndMinutes,
            expectedArrivalTime: windowEval.expectedArrivalTime,
            expectedEndTime: windowEval.expectedEndTime,
            plannedMealSlot: windowEval.plannedMealSlot,
            exclusionReason,
            _rankScore: score
        };

        candidate.reason = buildRestaurantReason(candidate, {
            isExcluded: Boolean(exclusionReason),
            exclusionReason,
            budgetLabel
        });

        return candidate;
    });

    const compareRestaurants = (a, b) => (
        a._rankScore - b._rankScore ||
        a.approxDetourKm - b.approxDetourKm ||
        a.estimatedCostPerPerson - b.estimatedCostPerPerson ||
        String(a.id).localeCompare(String(b.id))
    );

    const matchingCandidates = enriched
        .filter((r) => r.matchesPreference && r.isOpenAtLunch !== false)
        .sort(compareRestaurants);

    const broadenedCandidates = enriched
        .filter((r) => !(r.matchesPreference && r.isOpenAtLunch !== false))
        .sort((a, b) => (
            (a.matchesPreference === b.matchesPreference ? 0 : a.matchesPreference ? -1 : 1) ||
            compareRestaurants(a, b)
        ));

    const allDistrictCandidates = [...matchingCandidates, ...broadenedCandidates];

    if (matchingCandidates.length === 0) {
        const closedMatchesCount = enriched.filter((r) => r.matchesPreference && r.isOpenAtLunch === false).length;
        const lunchTimeStr = formatClockTime(referenceLunchMinutes);
        const noMatchMessage = closedMatchesCount > 0
            ? `No ${normalizedPref} Kitchen options in ${cityId} are open for your calculated lunch window (after ${lunchTimeStr}). Toggle "Show all food options" to inspect ${broadenedCandidates.length} other option(s).`
            : `No ${normalizedPref} Kitchen restaurants open for lunch are listed in ${cityId}. Toggle "Show all food options" to inspect ${broadenedCandidates.length} local option(s).`;

        return {
            status: 'no_match',
            district: cityId,
            requestedPreference: normalizedPref,
            budgetTier: normalizedBudget,
            plannedLunchMinutes: referenceLunchMinutes,
            prevStopEndMinutes,
            recommended: null,
            alternatives: [],
            matchingCandidates: [],
            broadenedCandidates,
            allDistrictCandidates,
            noMatchMessage
        };
    }

    return {
        status: 'matched',
        district: cityId,
        requestedPreference: normalizedPref,
        budgetTier: normalizedBudget,
        plannedLunchMinutes: referenceLunchMinutes,
        prevStopEndMinutes,
        recommended: matchingCandidates[0],
        alternatives: matchingCandidates.slice(1, 3),
        matchingCandidates,
        broadenedCandidates,
        allDistrictCandidates,
        noMatchMessage: null
    };
}

function buildHotelReason(hotel, { travelers, hasDistinctNextStop }) {
    const tierText = hotel.matchesBudgetTier
        ? `${hotel.priceTier.charAt(0).toUpperCase() + hotel.priceTier.slice(1)} tier fit`
        : `${hotel.priceTier} tier`;
    const roomText = `${hotel.roomsNeeded} room${hotel.roomsNeeded > 1 ? 's' : ''} (cap ${hotel.roomCapacity}/room)`;
    const priceText = `₹${hotel.estimatedStayCost.toLocaleString('en-IN')} total for ${travelers}`;
    const routeText = hasDistinctNextStop
        ? `~${hotel.approxRouteDistanceKm} km route link (Day end → next start)`
        : `~${hotel.approxDistanceFromDayEndKm} km from final stop`;

    return `${tierText} · ${roomText} · ${priceText} · ${routeText}`;
}

export function rankHotelsForNight({
    cityId,
    budgetTier = 'moderate',
    budget = null,
    travelerCount = 2,
    endCoords = null,
    nextDayStartCoords = null
} = {}) {
    const travelers = Math.max(1, Number(travelerCount) || 2);
    const normalizedBudget = normalizeBudgetTier(budget ?? budgetTier ?? 'moderate');
    const districtHotels = getHotelsForDistrict(cityId);

    if (districtHotels.length === 0) {
        return {
            status: 'no_district_data',
            district: cityId,
            budgetTier: normalizedBudget,
            travelerCount: travelers,
            recommended: null,
            alternatives: [],
            candidates: [],
            noMatchMessage: `No curated hotel listings are available for ${cityId} in this release.`
        };
    }

    const tierOrder = { budget: 0, moderate: 1, luxury: 2 };
    const targetTierIdx = tierOrder[normalizedBudget] ?? 1;
    const directLegKm = endCoords && nextDayStartCoords ? haversineKm(endCoords, nextDayStartCoords) : 0;
    const hasDistinctNextStop = Boolean(
        endCoords && nextDayStartCoords && haversineKm(endCoords, nextDayStartCoords) > 0.25
    );

    const enriched = districtHotels.map((hotel) => {
        const capacity = Math.max(1, Number(hotel.roomCapacity) || 2);
        const roomsNeeded = Math.max(1, Math.ceil(travelers / capacity));
        const estimatedStayCost = hotel.estimatedPricePerNight * roomsNeeded;

        const distFromLastSight = endCoords ? haversineKm(endCoords, hotel.coordinates) : 0;
        const distToNextSight = nextDayStartCoords ? haversineKm(hotel.coordinates, nextDayStartCoords) : distFromLastSight;
        const combinedRouteKm = distFromLastSight + distToNextSight;
        const routeDetourKm = endCoords && nextDayStartCoords
            ? Math.max(0, combinedRouteKm - directLegKm)
            : distFromLastSight;

        const hotelTierIdx = tierOrder[normalizeBudgetTier(hotel.priceTier)] ?? 1;
        const tierPenalty = Math.abs(hotelTierIdx - targetTierIdx) * 100;

        // Explicit blend of (a) route position, (b) roomCapacity / roomsNeeded, and (c) total group price + budget alignment
        const routeScore = combinedRouteKm * 0.65 + routeDetourKm * 0.5;
        const roomFitPenalty = (roomsNeeded - 1) * 14 + Math.max(0, roomsNeeded * capacity - travelers) * 1.5;
        const priceFactor = normalizedBudget === 'budget'
            ? estimatedStayCost * 0.012
            : normalizedBudget === 'luxury'
                ? estimatedStayCost * 0.001
                : estimatedStayCost * 0.0045;

        const sortScore = Number((tierPenalty + routeScore + roomFitPenalty + priceFactor).toFixed(3));

        const candidate = {
            ...hotel,
            roomCapacity: capacity,
            roomsNeeded,
            estimatedStayCost,
            approxDistanceFromDayEndKm: Number(distFromLastSight.toFixed(1)),
            approxDistanceToNextStartKm: Number(distToNextSight.toFixed(1)),
            approxRouteDistanceKm: Number(combinedRouteKm.toFixed(1)),
            approxRouteDetourKm: Number(routeDetourKm.toFixed(1)),
            matchesBudgetTier: normalizeBudgetTier(hotel.priceTier) === normalizedBudget,
            _sortScore: sortScore
        };

        candidate.reason = buildHotelReason(candidate, { travelers, hasDistinctNextStop });
        return candidate;
    }).sort((a, b) => (
        a._sortScore - b._sortScore ||
        a.approxRouteDistanceKm - b.approxRouteDistanceKm ||
        a.estimatedStayCost - b.estimatedStayCost ||
        String(a.id).localeCompare(String(b.id))
    ));

    return {
        status: 'matched',
        district: cityId,
        budgetTier: normalizedBudget,
        travelerCount: travelers,
        recommended: enriched[0],
        alternatives: enriched.slice(1, 3),
        candidates: enriched,
        noMatchMessage: null
    };
}

function buildMealActivity(restaurant, dayNumber, cityLabel, travelerCount) {
    const travelers = Math.max(1, Number(travelerCount) || 2);
    const totalMealCost = Math.round(restaurant.estimatedCostPerPerson * travelers);
    const { isPureVegKitchen, kitchenType } = resolveKitchenMetadata(restaurant);
    const isUnverified = restaurant.hoursStatus === 'unverified' || restaurant.openMinutes == null || restaurant.closeMinutes == null;
    const hoursDisplay = isUnverified
        ? 'Hours not verified'
        : (restaurant.openingHours || 'Hours not verified');

    return {
        id: `d${dayNumber}_meal_${restaurant.id}`,
        day: dayNumber,
        destination: cityLabel,
        destinationId: restaurant.district,
        place: restaurant.name,
        category: 'meal',
        categoryLabel: 'Food Spot',
        icon: '🍴',
        activity: `Lunch Stop: ${restaurant.name}`,
        description: `${restaurant.specialties}. ${restaurant.area ? `Located at ${restaurant.area}.` : ''}`,
        estimatedDuration: '1 hr',
        distance: '~0.0 km (Approximate distance)',
        travelTime: '~10 mins',
        estimatedCost: totalMealCost,
        image: restaurant.image || '/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat1.jpg',
        images: restaurant.image ? [restaurant.image] : ['/varansi/Dashashwamedh Ghat/Dashashwamedh Ghat1.jpg'],
        googleImagesUrl: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`${restaurant.name} ${restaurant.districtLabel || cityLabel}`)}`,
        googleMapsUrl: restaurant.mapsUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${restaurant.name}, ${restaurant.districtLabel || cityLabel}, Uttar Pradesh`)}`,
        coordinates: restaurant.coordinates,
        insiderTip: isUnverified
            ? `Estimated ₹${restaurant.estimatedCostPerPerson}/person · Hours not verified${restaurant.isDemoData ? ' (Demo Data)' : ''}.`
            : `${hoursDisplay} · Estimated ₹${restaurant.estimatedCostPerPerson}/person${restaurant.isDemoData ? ' (Demo Data)' : ''}.`,
        tags: [...(restaurant.foodTags || []), 'Lunch Stop'],
        isUserPreferenceMatch: true,
        matchBadge: `🍴 Recommended ${kitchenType} Lunch`,
        recommendationReason: restaurant.reason || null,
        meal: {
            ...restaurant,
            type: 'Lunch',
            kitchenType,
            isPureVegKitchen,
            recommendation: restaurant.specialties,
            costPerPerson: restaurant.estimatedCostPerPerson,
            totalMealCost,
            travelers,
            hoursStatus: restaurant.hoursStatus || (isUnverified ? 'unverified' : 'open'),
            hoursLabel: hoursDisplay
        },
        stay: null
    };
}

function buildStayActivity(hotel, dayNumber, cityLabel, travelerCount) {
    const travelers = Math.max(1, Number(travelerCount) || 2);
    const capacity = Math.max(1, Number(hotel.roomCapacity) || 2);
    const roomsNeeded = Math.max(1, Math.ceil(travelers / capacity));
    const totalStayCost = Math.round(hotel.estimatedPricePerNight * roomsNeeded);

    return {
        id: `d${dayNumber}_stay_${hotel.id}`,
        day: dayNumber,
        destination: cityLabel,
        destinationId: hotel.district,
        place: hotel.name,
        category: 'stay',
        categoryLabel: 'Hotel / Stay',
        icon: '🏨',
        activity: `Overnight Stay: ${hotel.name}`,
        description: `${hotel.type || 'Accommodation'} in ${hotel.area || cityLabel}. Amenities: ${(hotel.amenities || []).join(', ')}.`,
        estimatedDuration: 'Overnight Stay',
        distance: '~0.0 km (Approximate distance)',
        travelTime: '~15 mins',
        estimatedCost: totalStayCost,
        image: hotel.image || '/varansi/Assi Ghat Varanasi/Assi Ghat Varanasi.jpg',
        images: hotel.image ? [hotel.image] : ['/varansi/Assi Ghat Varanasi/Assi Ghat Varanasi.jpg'],
        googleImagesUrl: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`${hotel.name} ${hotel.districtLabel || cityLabel}`)}`,
        googleMapsUrl: hotel.mapsUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${hotel.name}, ${hotel.districtLabel || cityLabel}, Uttar Pradesh`)}`,
        coordinates: hotel.coordinates,
        insiderTip: `Estimated tariff ₹${hotel.estimatedPricePerNight}/room/night × ${roomsNeeded} room${roomsNeeded > 1 ? 's' : ''} (capacity ${capacity}/room)${hotel.isDemoData ? ' · Demo Data' : ''}.`,
        tags: [hotel.type || 'Overnight Stay', ...(hotel.amenities || []).slice(0, 2)],
        isUserPreferenceMatch: true,
        matchBadge: `🏨 Night ${dayNumber} Stay • ${roomsNeeded} Room${roomsNeeded > 1 ? 's' : ''}`,
        recommendationReason: hotel.reason || null,
        meal: null,
        stay: {
            ...hotel,
            category: hotel.type || hotel.priceTier,
            pricePerNight: hotel.estimatedPricePerNight,
            roomCapacity: capacity,
            roomsNeeded,
            estimatedStayCost: totalStayCost,
            totalStayCost,
            travelers
        }
    };
}

function getBaseAttractionId(actId) {
    return String(actId || '').replace(/^d\d+_act_\d+_/, '');
}

function isSightseeingActivity(act) {
    return act && act.category !== 'transit' && act.category !== 'meal' && act.category !== 'stay';
}

/**
 * Pure deterministic recalculator for timeline schedules, coordinate-based distances,
 * per-stop attraction recommendations & alternatives, mealMeta/stayMeta,
 * map stops, and group/per-person cost breakdowns.
 */
export function recalculateTripPlan(inputPlan) {
    if (!inputPlan || !Array.isArray(inputPlan.itinerary)) return inputPlan;

    const plan = structuredClone(inputPlan);
    const summary = plan.summary || {};
    const travelers = Math.max(1, Number(summary.travelers) || 2);
    const transportType = normalizeTransport(summary.transport || 'cab');
    const budgetTier = normalizeBudgetTier(summary.budgetTier || summary.budget || 'moderate');
    const foodPreference = normalizeFoodPreference(summary.foodPreference || 'Any');
    const pickupLoc = summary.pickupLocation || 'Varanasi';
    const userInterests = Array.isArray(summary.interests) && summary.interests.length > 0
        ? summary.interests
        : ['spiritual'];

    const pickupKey = inferCityIdFromLocation(pickupLoc);
    const pickupCoordinates = summary.pickupCoordinates || PICKUP_HUB_COORDS[pickupKey] || PICKUP_HUB_COORDS.banaras;

    summary.travelers = travelers;
    summary.travelersLabel = `${travelers} Traveler${travelers > 1 ? 's' : ''}`;
    summary.foodPreference = foodPreference;
    summary.budgetTier = budgetTier;
    summary.budget = summary.budget || budgetTier;
    summary.transport = transportType;
    summary.pickupLocation = pickupLoc;
    summary.pickupCoordinates = pickupCoordinates;

    let tripTransportTotal = 0;
    let tripSightseeingTotal = 0;
    let tripFoodTotal = 0;
    let tripAccommodationTotal = 0;

    let prevDayOvernightCoords = null;

    // Collect sightseeing IDs used across other days for non-duplicating swap alternatives
    const tripSightIdsByDay = plan.itinerary.map((d) =>
        new Set((d.activities || []).filter(isSightseeingActivity).map((a) => getBaseAttractionId(a.id)))
    );

    plan.itinerary = plan.itinerary.map((dayObj, dayIdx) => {
        const dayNum = dayObj.day || dayIdx + 1;
        const cityId = dayObj.destinationId || inferCityIdFromLocation(dayObj.destination);
        const rawActivities = Array.isArray(dayObj.activities) ? dayObj.activities : [];

        const transitStops = rawActivities.filter((a) => a.category === 'transit');
        const sightseeingStops = rawActivities.filter(isSightseeingActivity);

        const activeMealObj =
            dayObj.selectedMeal !== undefined
                ? dayObj.selectedMeal
                : rawActivities.find((a) => a.category === 'meal')?.meal || null;

        const activeStayObj =
            dayObj.selectedStay !== undefined
                ? dayObj.selectedStay
                : rawActivities.find((a) => a.category === 'stay')?.stay || null;

        const nextDayObj = plan.itinerary[dayIdx + 1];
        const nextDayFirstSight = nextDayObj?.activities?.find(
            (a) => isSightseeingActivity(a) && a.coordinates
        );

        const dayStartCursor = transitStops.length > 0 ? 480 : 510;
        const startAnchorCoords = dayIdx === 0
            ? pickupCoordinates
            : (prevDayOvernightCoords || transitStops[0]?.coordinates || sightseeingStops[0]?.coordinates || pickupCoordinates);

        // Estimate whether lunch sits after Stop 1 (2 stops, transit day, or long morning) or Stop 2 (3-stop early local morning)
        let afterStop1Mins = dayStartCursor;
        let anchorForStop1 = startAnchorCoords;
        for (const tStop of transitStops) {
            const tKm = haversineKm(anchorForStop1, tStop.coordinates || anchorForStop1);
            const tMins = tStop.baseHighwayMinutes || estimateSegmentTravelMinutes(tKm, transportType);
            afterStop1Mins += tMins;
            anchorForStop1 = tStop.coordinates || anchorForStop1;
        }
        if (sightseeingStops[0]) {
            const s1Km = haversineKm(anchorForStop1, sightseeingStops[0].coordinates || anchorForStop1);
            const s1Travel = (dayIdx === 0 && transitStops.length === 0 && s1Km < 0.25)
                ? 0
                : estimateSegmentTravelMinutes(s1Km, transportType);
            afterStop1Mins += s1Travel + parseDurationMinutes(sightseeingStops[0].estimatedDuration);
        }

        const placeLunchAfterStop2 = transitStops.length === 0 && sightseeingStops.length >= 3 && afterStop1Mins < 675;

        const assembled = [...transitStops];
        if (sightseeingStops.length > 0) {
            assembled.push(sightseeingStops[0]);
        }
        if (activeMealObj && !placeLunchAfterStop2) {
            assembled.push(buildMealActivity(activeMealObj, dayNum, dayObj.destination, travelers));
        }
        if (sightseeingStops.length > 1) {
            assembled.push(sightseeingStops[1]);
        }
        if (activeMealObj && placeLunchAfterStop2) {
            assembled.push(buildMealActivity(activeMealObj, dayNum, dayObj.destination, travelers));
        }
        for (let i = 2; i < sightseeingStops.length; i++) {
            assembled.push(sightseeingStops[i]);
        }
        if (activeStayObj) {
            assembled.push(buildStayActivity(activeStayObj, dayNum, dayObj.destination, travelers));
        }

        // Walk stops chronologically to update timings, distances & slot recommendations
        let cursorMins = dayStartCursor;
        let dayApproxDistanceKm = 0;
        let dayApproxTravelMins = 0;
        let dayTransportCost = 0;
        let daySightseeingCost = 0;
        let dayFoodCost = 0;
        let dayAccommodationCost = 0;
        let daySightseeingDurationMins = 0;

        let prevCoords = startAnchorCoords;
        let prevOriginLabel = dayIdx === 0 ? `${pickupLoc.split(' ')[0]} pickup` : 'overnight stay';

        // Collect all IDs visited on other days so swap suggestions avoid duplicates
        const visitedOtherDays = new Set();
        tripSightIdsByDay.forEach((setIds, i) => {
            if (i !== dayIdx) {
                setIds.forEach((id) => visitedOtherDays.add(id));
            }
        });
        const currentDaySightIds = tripSightIdsByDay[dayIdx] || new Set();

        let lunchWindowMinutes = null;
        let lunchPrevEndMinutes = null;
        let lunchPrevCoords = sightseeingStops[0]?.coordinates || startAnchorCoords;
        let lunchNextCoords = sightseeingStops[1]?.coordinates || lunchPrevCoords;
        let stop1EndMins = null;
        let stop1Coords = null;
        let stop2EndMins = null;
        let stop2Coords = null;

        if (placeLunchAfterStop2) {
            lunchPrevCoords = sightseeingStops[1]?.coordinates || lunchPrevCoords;
            lunchNextCoords = sightseeingStops[2]?.coordinates || lunchPrevCoords;
        }

        let sightIndexCounter = 0;

        const updatedActivities = assembled.map((act, idx) => {
            const copy = { ...act };
            const coords = copy.coordinates || prevCoords;
            const rawKm = haversineKm(prevCoords, coords);
            const approxKm = Number(rawKm.toFixed(1));
            const isInitialPickupOrigin = dayIdx === 0 && idx === 0 && approxKm < 0.25;

            const isTransit = copy.category === 'transit';
            const travelMins = isInitialPickupOrigin
                ? 0
                : isTransit && copy.baseHighwayMinutes
                    ? copy.baseHighwayMinutes
                    : estimateSegmentTravelMinutes(approxKm, transportType);

            dayApproxDistanceKm += approxKm;
            dayApproxTravelMins += travelMins;

            // Transit activities represent the highway journey itself (avoid double-counting travel + duration)
            if (copy.category === 'meal') {
                const rawPrevEnd = cursorMins;
                lunchPrevEndMinutes = rawPrevEnd >= 690 ? rawPrevEnd : 720;
                lunchPrevCoords = prevCoords;
                cursorMins = lunchPrevEndMinutes + travelMins;
            } else if (!isTransit) {
                cursorMins += travelMins;
            }

            const startStr = formatClockTime(cursorMins);

            if (copy.category === 'stay') {
                copy.startTime = startStr;
                copy.endTime = 'Next Morning';
                copy.timeSlot = `${startStr} onwards (Overnight)`;
                copy.estimatedDuration = 'Overnight Stay';
                copy.distance = formatApproxDistance(approxKm);
                copy.travelTime = travelMins > 0 ? `~${travelMins} mins` : 'Same locality';
                copy.approxDistanceKm = approxKm;
                copy.approxTravelMinutes = travelMins;
                dayAccommodationCost += copy.estimatedCost || 0;
            } else {
                const durMins = isTransit
                    ? travelMins
                    : (copy.category === 'meal' ? 60 : parseDurationMinutes(copy.estimatedDuration));
                const endMins = cursorMins + durMins;
                const endStr = formatClockTime(endMins);

                copy.startTime = startStr;
                copy.endTime = endStr;
                copy.timeSlot = `${startStr} – ${endStr}`;
                copy.approxDistanceKm = approxKm;
                copy.approxTravelMinutes = travelMins;

                if (isTransit) {
                    copy.distance = `${approxKm.toFixed(1)} km (Approximate distance)`;
                    dayTransportCost += copy.estimatedCost || 0;
                } else if (copy.category === 'meal') {
                    lunchWindowMinutes = cursorMins;
                    copy.distance = formatApproxDistance(approxKm);
                    copy.travelTime = travelMins > 0 ? `~${travelMins} mins` : 'On route';
                    dayFoodCost += copy.estimatedCost || 0;
                } else {
                    const currentSlotIdx = sightIndexCounter;
                    sightIndexCounter += 1;

                    if (sightIndexCounter === 1) {
                        stop1EndMins = endMins;
                        stop1Coords = coords;
                    } else if (sightIndexCounter === 2) {
                        stop2EndMins = endMins;
                        stop2Coords = coords;
                    }

                    copy.distance = isInitialPickupOrigin
                        ? '~0.0 km (Approximate distance · Starting point)'
                        : formatApproxDistance(approxKm);
                    copy.travelTime = isInitialPickupOrigin ? 'Starting point' : `~${travelMins} mins`;
                    daySightseeingDurationMins += durMins;
                    daySightseeingCost += copy.estimatedCost || 0;

                    // Compute slot-level recommendationMeta & up to 2 alternativeStops from current prevCoords
                    const citySights = DESTINATION_MASTER[cityId]?.sights || [];
                    const thisBaseId = getBaseAttractionId(copy.id);
                    const slotPool = citySights.filter((s) => (
                        s.id === thisBaseId || (!currentDaySightIds.has(s.id) && !visitedOtherDays.has(s.id))
                    ));
                    const effectivePool = slotPool.length > 0 ? slotPool : citySights;
                    const slotMeta = rankAttractionsForSlot({
                        cityId,
                        candidates: effectivePool,
                        landscapes: userInterests,
                        prevStopCoordinates: prevCoords,
                        pickupCoordinates,
                        originLabel: prevOriginLabel,
                        transportType,
                        slotIndex: currentSlotIdx,
                        budgetTier,
                        travelers
                    });

                    const selfRanked = slotMeta.candidates.find((c) => c.id === thisBaseId) || slotMeta.recommended;
                    const altCandidates = slotMeta.candidates.filter((c) => c.id !== thisBaseId).slice(0, 2);

                    const slotReason = selfRanked?.reason || copy.recommendationReason || buildAttractionReason({
                        isThemeMatch: Boolean(copy.isUserPreferenceMatch),
                        categoryLabel: copy.categoryLabel,
                        approxKm,
                        approxTravelMinutes: travelMins,
                        originLabel: prevOriginLabel,
                        fitsTimeBudget: true,
                        isDirectSelectedPlace: false
                    });

                    copy.recommendationReason = slotReason;
                    copy.recommendationMeta = {
                        recommended: selfRanked || copy,
                        alternatives: altCandidates,
                        candidates: slotMeta.candidates,
                        reason: slotReason
                    };
                    copy.alternativeStops = altCandidates.map((alt) => ({
                        id: alt.id,
                        place: alt.place,
                        category: alt.category,
                        categoryLabel: alt.categoryLabel,
                        estimatedDuration: alt.estimatedDuration,
                        estimatedCost: alt.estimatedCost,
                        approxDistanceFromPrevKm: alt.approxDistanceFromPrevKm,
                        approxTravelMinutes: alt.approxTravelMinutes,
                        reason: alt.reason,
                        candidate: alt
                    }));
                }

                cursorMins = endMins;
            }

            prevCoords = coords;
            prevOriginLabel = copy.place || (copy.category === 'transit' ? `${(dayObj.destination || cityId).split(' ')[0]} arrival hub` : 'previous stop');
            return copy;
        });

        if (transitStops.length === 0) {
            const perDayLocalPerPerson = transportType === 'cab' ? 300 : transportType === 'train' ? 120 : 80;
            dayTransportCost = perDayLocalPerPerson * travelers;
        }

        prevDayOvernightCoords = activeStayObj?.coordinates || updatedActivities[updatedActivities.length - 1]?.coordinates || prevCoords;

        if (lunchPrevEndMinutes == null) {
            const rawPreMealEnd = placeLunchAfterStop2
                ? (stop2EndMins ?? stop1EndMins ?? dayStartCursor)
                : (stop1EndMins ?? dayStartCursor);
            lunchPrevEndMinutes = rawPreMealEnd >= 690 ? rawPreMealEnd : 720;
            lunchPrevCoords = placeLunchAfterStop2
                ? (stop2Coords || lunchPrevCoords)
                : (stop1Coords || lunchPrevCoords);
        }

        const plannedLunchMinutes = lunchWindowMinutes != null
            ? lunchWindowMinutes
            : lunchPrevEndMinutes;

        const mealMeta = rankRestaurantsForDay({
            cityId,
            foodPreference,
            budgetTier,
            prevStopEndMinutes: lunchPrevEndMinutes,
            prevStopCoords: lunchPrevCoords,
            plannedLunchMinutes,
            prevCoords: lunchPrevCoords,
            nextCoords: lunchNextCoords,
            transportType
        });

        const lastSightCoords =
            sightseeingStops[sightseeingStops.length - 1]?.coordinates || sightseeingStops[0]?.coordinates || startAnchorCoords;
        const stayMeta = rankHotelsForNight({
            cityId,
            budgetTier,
            travelerCount: travelers,
            endCoords: lastSightCoords,
            nextDayStartCoords: nextDayFirstSight?.coordinates || lastSightCoords
        });

        // Update recommendationReason & lunch window fields on meal/stay activities using freshly computed meta
        updatedActivities.forEach((act) => {
            if (act.category === 'meal' && act.meal) {
                const matchedRest = mealMeta.allDistrictCandidates.find((r) => r.id === act.meal.id);
                if (matchedRest) {
                    act.recommendationReason = matchedRest.reason;
                    act.meal.reason = matchedRest.reason;
                    act.meal.kitchenType = matchedRest.kitchenType;
                    act.meal.isPureVegKitchen = matchedRest.isPureVegKitchen;
                    act.meal.hoursStatus = matchedRest.hoursStatus;
                    act.meal.hoursLabel = matchedRest.hoursLabel;
                    act.meal.approxDetourKm = matchedRest.approxDetourKm;
                    act.meal.plannedMealSlot = matchedRest.plannedMealSlot;
                    act.meal.expectedArrivalTime = matchedRest.expectedArrivalTime;
                    act.meal.expectedEndTime = matchedRest.expectedEndTime;
                }
            } else if (act.category === 'stay' && act.stay) {
                const matchedHotel = stayMeta.candidates.find((h) => h.id === act.stay.id);
                if (matchedHotel) {
                    act.recommendationReason = matchedHotel.reason;
                    act.stay.reason = matchedHotel.reason;
                    act.stay.approxRouteDistanceKm = matchedHotel.approxRouteDistanceKm;
                }
            }
        });

        const syncedMeal = updatedActivities.find((a) => a.category === 'meal')?.meal || activeMealObj || null;
        const syncedStay = updatedActivities.find((a) => a.category === 'stay')?.stay || activeStayObj || null;

        // Build day-level attractionMeta for district swap pickers
        const citySightsAll = DESTINATION_MASTER[cityId]?.sights || [];
        const dayAttractionRanking = rankAttractionsForSlot({
            cityId,
            candidates: citySightsAll,
            landscapes: userInterests,
            prevStopCoordinates: transitStops.length > 0 ? (transitStops[0]?.coordinates || startAnchorCoords) : startAnchorCoords,
            pickupCoordinates,
            originLabel: transitStops.length > 0 ? `${(dayObj.destination || cityId).split(' ')[0]} arrival hub` : `${pickupLoc.split(' ')[0]} pickup`,
            transportType,
            budgetTier,
            travelers
        });

        const annotatedDistrictCandidates = dayAttractionRanking.candidates.map((c) => ({
            ...c,
            alreadyInDay: currentDaySightIds.has(c.id),
            alreadyInTrip: currentDaySightIds.has(c.id) || visitedOtherDays.has(c.id)
        }));
        const dayAttractionAlternatives = annotatedDistrictCandidates.filter((c) => !c.alreadyInTrip).slice(0, 2);
        const dayAttractionMeta = {
            recommended: updatedActivities.find(isSightseeingActivity)?.recommendationMeta?.recommended || dayAttractionRanking.recommended,
            alternatives: dayAttractionAlternatives,
            candidates: annotatedDistrictCandidates,
            reason: `Ranked ${annotatedDistrictCandidates.length} ${cityId} attractions by theme fit & route distance`
        };

        const dayTotalCost = dayTransportCost + daySightseeingCost + dayFoodCost + dayAccommodationCost;
        tripTransportTotal += dayTransportCost;
        tripSightseeingTotal += daySightseeingCost;
        tripFoodTotal += dayFoodCost;
        tripAccommodationTotal += dayAccommodationCost;

        const avgApproxDistanceLabel = `~${dayApproxDistanceKm.toFixed(1)} km (Approximate distance)`;

        const dayFoodStopsSelected = syncedMeal ? 1 : 0;
        const dayStaysSelected = syncedStay ? 1 : 0;

        return {
            ...dayObj,
            selectedMeal: syncedMeal,
            selectedStay: syncedStay,
            mealRemovedByUser: Boolean(dayObj.mealRemovedByUser),
            stayRemovedByUser: Boolean(dayObj.stayRemovedByUser),
            stayExcludedByDefault: plan.itinerary.length === 1 && !syncedStay,
            mealMeta,
            stayMeta,
            attractionMeta: dayAttractionMeta,
            recommendationMeta: dayAttractionMeta,
            activities: updatedActivities,
            schedule: updatedActivities,
            daySummary: {
                ...(dayObj.daySummary || {}),
                sightseeingCount: sightseeingStops.length,
                totalSightseeingDuration: formatDurationLabel(daySightseeingDurationMins),
                totalSightseeingMinutes: daySightseeingDurationMins,
                totalDistance: avgApproxDistanceLabel,
                approxDistanceKm: Number(dayApproxDistanceKm.toFixed(1)),
                totalTravelTime: `~${formatDurationLabel(dayApproxTravelMins)} approx transit`,
                estimatedDayCost: dayTotalCost,
                dayCostBreakdown: {
                    transport: dayTransportCost,
                    sightseeing: daySightseeingCost,
                    food: dayFoodCost,
                    accommodation: dayAccommodationCost,
                    foodIncluded: dayFoodStopsSelected > 0,
                    accommodationIncluded: dayStaysSelected > 0,
                    foodStopsSelected: dayFoodStopsSelected,
                    staysSelected: dayStaysSelected
                },
                touristSpotsCovered: sightseeingStops.map((a) => a.place)
            }
        };
    });

    const groupTotal = tripTransportTotal + tripSightseeingTotal + tripFoodTotal + tripAccommodationTotal;
    const perPersonTotal = Math.round(groupTotal / travelers);
    const totalFoodStopsSelected = plan.itinerary.filter((d) => Boolean(d.selectedMeal)).length;
    const totalStaysSelected = plan.itinerary.filter((d) => Boolean(d.selectedStay)).length;

    summary.budgetPerPerson = perPersonTotal;
    summary.costBreakdown = {
        transport: tripTransportTotal,
        sightseeing: tripSightseeingTotal,
        food: tripFoodTotal,
        accommodation: tripAccommodationTotal,
        groupTotal,
        perPerson: perPersonTotal,
        foodIncluded: totalFoodStopsSelected > 0,
        accommodationIncluded: totalStaysSelected > 0,
        foodStopsSelected: totalFoodStopsSelected,
        staysSelected: totalStaysSelected
    };
    summary.estimatedTotalCost = {
        min: groupTotal,
        max: groupTotal,
        calculatedTotal: groupTotal,
        perPerson: perPersonTotal,
        formatted: `₹${groupTotal.toLocaleString('en-IN')}`
    };

    const selectedMeals = plan.itinerary.map((d) => d.selectedMeal).filter(Boolean);
    const selectedStays = plan.itinerary.map((d) => d.selectedStay).filter(Boolean);

    plan.summary = summary;
    plan.foodAndStay = {
        budgetTier,
        foodPreference,
        stays: selectedStays,
        foodSpots: selectedMeals,
        foods: selectedMeals
    };

    if (plan.mapRoute) {
        const totalApproxKm = plan.itinerary.reduce(
            (sum, d) => sum + (d.daySummary?.approxDistanceKm || 0),
            0
        );
        plan.mapRoute = {
            ...plan.mapRoute,
            startingLocation: pickupLoc,
            pickupCoordinates,
            totalCircuitDistanceKm: Number(totalApproxKm.toFixed(1)),
            distanceIsApproximate: true
        };
    }

    return plan;
}

export function applyDefaultMealsAndStays(tripPlan, formData = {}) {
    if (!tripPlan || !Array.isArray(tripPlan.itinerary)) return tripPlan;

    const totalDays = tripPlan.itinerary.length;
    const travelers = Math.max(1, Number(tripPlan.summary?.travelers || formData.people || formData.travellerCount) || 2);
    const budgetTier = normalizeBudgetTier(tripPlan.summary?.budgetTier || formData.budgetTier || formData.budget || 'moderate');
    const foodPreference = normalizeFoodPreference(formData.foodPreference || tripPlan.summary?.foodPreference || 'Any');
    const transportType = normalizeTransport(tripPlan.summary?.transport || formData.transport || 'cab');

    let prevOvernightCoords = null;
    const pickupHubCoords = tripPlan.summary?.pickupCoordinates || PICKUP_HUB_COORDS.banaras;

    const enrichedDays = tripPlan.itinerary.map((dayObj, idx) => {
        const cityId = dayObj.destinationId;
        const activities = dayObj.activities || [];
        const transitStops = activities.filter((a) => a.category === 'transit');
        const sights = activities.filter(isSightseeingActivity);

        let cursor = transitStops.length > 0 ? 480 : 510;
        let anchor = idx === 0
            ? pickupHubCoords
            : (prevOvernightCoords || transitStops[0]?.coordinates || sights[0]?.coordinates || pickupHubCoords);

        for (const tStop of transitStops) {
            const tKm = haversineKm(anchor, tStop.coordinates || anchor);
            const tMins = tStop.baseHighwayMinutes || estimateSegmentTravelMinutes(tKm, transportType);
            cursor += tMins;
            anchor = tStop.coordinates || anchor;
        }

        let afterStop1 = cursor;
        if (sights[0]) {
            const s1Km = Number(haversineKm(anchor, sights[0].coordinates || anchor).toFixed(1));
            const s1Trav = (idx === 0 && transitStops.length === 0 && s1Km < 0.25)
                ? 0
                : estimateSegmentTravelMinutes(s1Km, transportType);
            afterStop1 = cursor + s1Trav + parseDurationMinutes(sights[0].estimatedDuration);
        }

        const placeLunchAfterStop2 = transitStops.length === 0 && sights.length >= 3 && afterStop1 < 675;
        let rawPrevStopEnd = afterStop1;
        let lunchPrevCoords = sights[0]?.coordinates || anchor;

        if (placeLunchAfterStop2 && sights[1]) {
            const s1Coords = sights[0]?.coordinates || anchor;
            const s2Km = Number(haversineKm(s1Coords, sights[1].coordinates || s1Coords).toFixed(1));
            const s2Trav = estimateSegmentTravelMinutes(s2Km, transportType);
            rawPrevStopEnd = afterStop1 + s2Trav + parseDurationMinutes(sights[1].estimatedDuration);
            lunchPrevCoords = sights[1]?.coordinates || s1Coords;
        }

        const effectivePrevStopEnd = rawPrevStopEnd >= 690 ? rawPrevStopEnd : 720;
        const nextSight = placeLunchAfterStop2 ? (sights[2] || sights[1]) : (sights[1] || sights[0]);
        const afternoonCoords = nextSight?.coordinates || lunchPrevCoords;

        const mealRank = rankRestaurantsForDay({
            cityId,
            foodPreference,
            budgetTier,
            prevStopEndMinutes: effectivePrevStopEnd,
            prevStopCoords: lunchPrevCoords,
            plannedLunchMinutes: effectivePrevStopEnd,
            prevCoords: lunchPrevCoords,
            nextCoords: afternoonCoords,
            transportType
        });

        let defaultStay = null;
        const lastSightCoords = sights[sights.length - 1]?.coordinates || lunchPrevCoords;
        if (totalDays > 1 && idx < totalDays - 1) {
            const nextDay = tripPlan.itinerary[idx + 1];
            const nextStartSight = nextDay?.activities?.find(
                (a) => isSightseeingActivity(a) && a.coordinates
            );
            const hotelRank = rankHotelsForNight({
                cityId,
                budgetTier,
                travelerCount: travelers,
                endCoords: lastSightCoords,
                nextDayStartCoords: nextStartSight?.coordinates || lastSightCoords
            });
            defaultStay = hotelRank.recommended || null;
        }

        prevOvernightCoords = defaultStay?.coordinates || lastSightCoords;

        return {
            ...dayObj,
            selectedMeal: mealRank.recommended || null,
            selectedStay: defaultStay,
            mealRemovedByUser: false,
            stayRemovedByUser: false
        };
    });

    return recalculateTripPlan({
        ...tripPlan,
        summary: {
            ...(tripPlan.summary || {}),
            foodPreference,
            budgetTier
        },
        itinerary: enrichedDays
    });
}

function stableHash(str) {
    let hash = 2166136261;
    for (let i = 0; i < str.length; i++) {
        hash ^= str.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36).padStart(6, '0');
}

function buildTransitDetails(fromCityId, toCityId, transportType) {
    if (!toCityId || fromCityId === toCityId) {
        return {
            route: 'Local city transit & local sightseeing loop',
            distance: '15–25 km intra-city',
            distanceKm: 20,
            duration: transportType === 'cab' ? '20–30 mins' : transportType === 'train' ? '15 mins' : '45 mins',
            costPerPerson: transportType === 'cab' ? 250 : transportType === 'train' ? 80 : 50
        };
    }

    const intercityDistances = {
        banaras_allahabad: { km: 125, cabHr: '2.2 hrs', trainHr: '1.5 hrs', busHr: '3 hrs', cabCost: 650, trainCost: 180, busCost: 140 },
        allahabad_banaras: { km: 125, cabHr: '2.2 hrs', trainHr: '1.5 hrs', busHr: '3 hrs', cabCost: 650, trainCost: 180, busCost: 140 },
        banaras_mirzapur: { km: 65, cabHr: '1.3 hrs', trainHr: '1 hr', busHr: '1.8 hrs', cabCost: 400, trainCost: 90, busCost: 80 },
        mirzapur_banaras: { km: 65, cabHr: '1.3 hrs', trainHr: '1 hr', busHr: '1.8 hrs', cabCost: 400, trainCost: 90, busCost: 80 },
        mirzapur_allahabad: { km: 90, cabHr: '1.8 hrs', trainHr: '1.2 hrs', busHr: '2.3 hrs', cabCost: 500, trainCost: 120, busCost: 100 },
        allahabad_mirzapur: { km: 90, cabHr: '1.8 hrs', trainHr: '1.2 hrs', busHr: '2.3 hrs', cabCost: 500, trainCost: 120, busCost: 100 },
        mirzapur_sonbhadra: { km: 75, cabHr: '1.8 hrs', trainHr: '2 hrs', busHr: '2.5 hrs', cabCost: 450, trainCost: 100, busCost: 90 },
        sonbhadra_mirzapur: { km: 75, cabHr: '1.8 hrs', trainHr: '2 hrs', busHr: '2.5 hrs', cabCost: 450, trainCost: 100, busCost: 90 },
        banaras_sonbhadra: { km: 110, cabHr: '2.5 hrs', trainHr: '2.5 hrs', busHr: '3.2 hrs', cabCost: 600, trainCost: 150, busCost: 120 },
        sonbhadra_banaras: { km: 110, cabHr: '2.5 hrs', trainHr: '2.5 hrs', busHr: '3.2 hrs', cabCost: 600, trainCost: 150, busCost: 120 },
        allahabad_sonbhadra: { km: 165, cabHr: '3.5 hrs', trainHr: '3.5 hrs', busHr: '4.5 hrs', cabCost: 850, trainCost: 220, busCost: 180 },
        sonbhadra_allahabad: { km: 165, cabHr: '3.5 hrs', trainHr: '3.5 hrs', busHr: '4.5 hrs', cabCost: 850, trainCost: 220, busCost: 180 }
    };

    const key = `${fromCityId}_${toCityId}`;
    const match = intercityDistances[key] || { km: 80, cabHr: '1.8 hrs', trainHr: '1.5 hrs', busHr: '2.5 hrs', cabCost: 450, trainCost: 120, busCost: 100 };

    let timeStr = match.cabHr;
    let costVal = match.cabCost;
    let modeLabel = 'Private AC Cab / Self-Drive';

    if (transportType === 'train') {
        timeStr = match.trainHr;
        costVal = match.trainCost;
        modeLabel = 'Express Superfast Train';
    } else if (transportType === 'bus') {
        timeStr = match.busHr;
        costVal = match.busCost;
        modeLabel = 'Inter-City State/Private Bus';
    }

    return {
        route: `Transit: ${DESTINATION_MASTER[fromCityId]?.name.split(' ')[0]} → ${DESTINATION_MASTER[toCityId]?.name.split(' ')[0]} via ${modeLabel}`,
        distance: `${match.km} km highway transit`,
        distanceKm: match.km,
        duration: timeStr,
        costPerPerson: costVal
    };
}

function buildAttractionActivity(sight, dayNumber, slotNumber, cityData, transportType, isMatch) {
    const cleanId = getBaseAttractionId(sight.id);
    return {
        id: `d${dayNumber}_act_${slotNumber}_${cleanId}`,
        day: dayNumber,
        destination: cityData.name,
        destinationId: sight.destinationId || cityData.id || inferCityIdFromLocation(cityData.name),
        place: sight.place,
        category: sight.category,
        categoryLabel: sight.categoryLabel,
        icon: sight.icon,
        startTime: sight.startTime || '09:00 AM',
        endTime: sight.endTime || '11:00 AM',
        timeSlot: sight.timeSlot || '09:00 AM – 11:00 AM',
        activity: sight.activity,
        description: sight.description,
        estimatedDuration: sight.estimatedDuration || sight.duration || '1.5 hrs',
        distance: sight.distFromBase || '~2.0 km (Approximate distance)',
        travelTime: transportType === 'cab'
            ? (sight.travelTimeCab || '~15 mins')
            : transportType === 'train'
                ? (sight.travelTimeTrain && sight.travelTimeTrain !== '—' ? sight.travelTimeTrain : (sight.travelTimeCab || '~15 mins'))
                : (sight.travelTimeBus || '~20 mins'),
        meal: null,
        stay: null,
        estimatedCost: sight.estimatedCost || 0,
        image: sight.image || cityData.image,
        images: sight.images || (cityData.images || [cityData.image]),
        googleImagesUrl: sight.googleImagesUrl || getGoogleImagesUrl(sight.place, cityData.name),
        googleMapsUrl: sight.googleMapsUrl || getGoogleMapsPlaceUrl(sight.place, cityData.name),
        coordinates: sight.coordinates || cityData.coordinates,
        insiderTip: sight.insiderTip,
        tags: sight.tags,
        isUserPreferenceMatch: isMatch,
        matchBadge: isMatch ? `🌟 Priority: Matches your ${sight.categoryLabel} preference` : null,
        recommendationReason: sight.recommendationReason || sight.reason || null,
        recommendationMeta: sight.recommendationMeta || null,
        alternativeStops: sight.alternativeStops || []
    };
}

/**
 * Pure deterministic Trip Plan generator.
 */
export function generateTripPlan(rawFormData = {}, customRanked = null) {
    const normalizedForm = normalizeTripInputs(rawFormData);
    const ranked = customRanked || evaluateUPDestinations(normalizedForm);
    const totalDays = normalizedForm.days;
    const people = normalizedForm.people;
    const budgetTier = normalizedForm.budgetTier;
    const transportType = normalizedForm.transport;
    const userInterests = normalizedForm.landscapes;
    const pickupLoc = normalizedForm.pickupLocation;
    const foodPreference = normalizedForm.foodPreference;
    const startCityId = normalizedForm.startCityId;
    const pickupCoordinates = normalizedForm.pickupCoordinates;

    const destinationHasMatchingSights = (cityId) => {
        const sights = DESTINATION_MASTER[cityId]?.sights || [];
        return sights.some((s) => isAttractionInterestMatch(s.category, userInterests));
    };

    const startCityObj = ranked.find((c) => c.id === startCityId) || {
        id: startCityId,
        name: DESTINATION_MASTER[startCityId]?.name || startCityId,
        tagline: DESTINATION_MASTER[startCityId]?.tagline || '',
        image: DESTINATION_MASTER[startCityId]?.image || '',
        images: DESTINATION_MASTER[startCityId]?.images || [],
        scores: { final: 96 },
        matchReasons: ['Direct Hub Start', 'Custom Attraction Anchor'],
        highlights: (DESTINATION_MASTER[startCityId]?.sights || []).slice(0, 3).map((s) => s.place)
    };

    const categoryMatchingCities = ranked.filter((c) => destinationHasMatchingSights(c.id));
    const viableCities = categoryMatchingCities.length > 0 ? categoryMatchingCities : ranked;

    let circuitCities = [];
    let isPickupGatewayOnly = false;
    const isExtendedHub = startCityId === 'lucknow' || startCityId === 'ayodhya' || startCityId === 'mathura';

    if (isExtendedHub || destinationHasMatchingSights(startCityId) || normalizedForm.selectedPlace) {
        if (totalDays === 1) {
            circuitCities = [startCityObj];
        } else if (totalDays === 2) {
            if (isExtendedHub) {
                const secondId = startCityId === 'lucknow' ? 'ayodhya' : startCityId === 'ayodhya' ? 'banaras' : 'lucknow';
                circuitCities = [startCityObj, { id: secondId, name: DESTINATION_MASTER[secondId].name }];
            } else {
                const nextCity = viableCities.find((c) => c.id !== startCityId) || startCityObj;
                circuitCities = [startCityObj, nextCity];
            }
        } else if (totalDays <= 4) {
            if (isExtendedHub) {
                const secondId = startCityId === 'lucknow' ? 'ayodhya' : startCityId === 'ayodhya' ? 'banaras' : 'ayodhya';
                const thirdId = startCityId === 'lucknow' ? 'banaras' : startCityId === 'ayodhya' ? 'allahabad' : 'lucknow';
                circuitCities = [
                    startCityObj,
                    { id: secondId, name: DESTINATION_MASTER[secondId].name },
                    { id: thirdId, name: DESTINATION_MASTER[thirdId].name }
                ];
            } else {
                const others = viableCities.filter((c) => c.id !== startCityId);
                circuitCities = [startCityObj, others[0] || startCityObj, others[1] || others[0] || startCityObj];
            }
        } else {
            const others = viableCities.filter((c) => c.id !== startCityId);
            circuitCities = [startCityObj, ...others];
        }
    } else {
        isPickupGatewayOnly = true;
        const primaryDest = viableCities[0] || startCityObj;
        const secondaryDest = viableCities[1] || primaryDest;
        const tertiaryDest = viableCities[2] || secondaryDest;
        circuitCities = totalDays <= 4 ? [primaryDest, secondaryDest] : [primaryDest, secondaryDest, tertiaryDest];
    }

    const uniqueCircuit = Array.from(new Set(circuitCities.map((c) => c.id)))
        .map((id) => ranked.find((c) => c.id === id) || { id, name: DESTINATION_MASTER[id]?.name || id });

    const topCity = uniqueCircuit[0] || startCityObj;
    const routeCircuitNames = isPickupGatewayOnly
        ? [DESTINATION_MASTER[startCityId]?.name.split(' ')[0], ...uniqueCircuit.map((c) => c.name.split(' ')[0])]
        : uniqueCircuit.map((c) => c.name.split(' ')[0]);
    const routeCircuitString = routeCircuitNames.join(' → ');

    const itineraryDays = [];
    let cumulativeCost = 0;

    const visitedSightIds = new Set();
    const visitedPlaceNames = new Set();

    const isSightVisited = (sight) => {
        if (!sight) return true;
        const norm = (sight.place || '').toLowerCase().trim();
        return visitedSightIds.has(sight.id) || visitedPlaceNames.has(norm);
    };

    const markVisited = (sight) => {
        if (!sight) return;
        visitedSightIds.add(sight.id);
        visitedPlaceNames.add((sight.place || '').toLowerCase().trim());
    };

    for (let dayNum = 1; dayNum <= totalDays; dayNum++) {
        let cityIndex = 0;
        if (uniqueCircuit.length === 1) {
            cityIndex = 0;
        } else if (uniqueCircuit.length === 2) {
            cityIndex = dayNum <= Math.ceil(totalDays / 2) ? 0 : 1;
        } else if (uniqueCircuit.length === 3) {
            if (dayNum === 1) cityIndex = 0;
            else if (dayNum <= Math.ceil(totalDays * 0.6)) cityIndex = 1;
            else cityIndex = 2;
        } else {
            const fraction = (dayNum - 1) / totalDays;
            cityIndex = Math.min(uniqueCircuit.length - 1, Math.floor(fraction * uniqueCircuit.length));
        }

        const activeCityObj = uniqueCircuit[cityIndex] || uniqueCircuit[0];
        const activeCityId = activeCityObj.id;
        const cityData = { id: activeCityId, ...(DESTINATION_MASTER[activeCityId] || DESTINATION_MASTER.banaras) };

        let prevCityId = activeCityId;
        let isTransitDay = false;

        if (dayNum === 1) {
            if (isPickupGatewayOnly && startCityId !== activeCityId) {
                isTransitDay = true;
                prevCityId = startCityId;
            }
        } else {
            prevCityId = itineraryDays[dayNum - 2]?.destinationId || activeCityId;
            isTransitDay = prevCityId !== activeCityId;
        }

        const transitInfo = buildTransitDetails(prevCityId, activeCityId, transportType);
        const activities = [];

        if (isTransitDay) {
            const transitTitle = (dayNum === 1 && isPickupGatewayOnly)
                ? `Morning Arrival & Pickup at ${DESTINATION_MASTER[prevCityId]?.name.split(' ')[0]} → Scenic Drive to ${cityData.name.split(' ')[0]}`
                : transitInfo.route;

            const transitDesc = (dayNum === 1 && isPickupGatewayOnly)
                ? `Welcome to Eastern Uttar Pradesh! Morning pickup from ${DESTINATION_MASTER[prevCityId]?.name} (Airport / Railway Hub) followed by a scenic drive along the highway to ${cityData.name}. Enjoy rolling Vindhyan terrain, rural vistas, and river crossings as you head into the attraction valley.`
                : `Smooth scenic transit from ${DESTINATION_MASTER[prevCityId]?.name} to ${cityData.name}. Enjoy rolling Vindhyan terrain, rural vistas, and river crossings along Eastern UP highways.`;

            activities.push({
                id: `d${dayNum}_act_transit`,
                day: dayNum,
                destination: cityData.name,
                destinationId: activeCityId,
                place: `${DESTINATION_MASTER[prevCityId]?.name.split(' ')[0]} to ${cityData.name.split(' ')[0]} Scenic Highway`,
                category: 'transit',
                categoryLabel: 'Scenic Intercity Transit',
                icon: transportType === 'train' ? '🚆' : transportType === 'bus' ? '🚌' : '🚗',
                startTime: '08:00 AM',
                endTime: '10:00 AM',
                timeSlot: '08:00 AM – 10:00 AM',
                activity: transitTitle,
                description: transitDesc,
                estimatedDuration: transitInfo.duration,
                baseHighwayMinutes: parseDurationMinutes(transitInfo.duration),
                distance: transitInfo.distance,
                travelTime: transitInfo.duration,
                meal: null,
                stay: null,
                estimatedCost: Math.round(transitInfo.costPerPerson * people),
                image: cityData.image,
                images: cityData.images || [cityData.image],
                googleImagesUrl: getGoogleImagesUrl(`${cityData.name} Scenic Highway`, cityData.name),
                googleMapsUrl: getGoogleMapsPlaceUrl(cityData.name, 'Uttar Pradesh'),
                coordinates: cityData.coordinates,
                insiderTip: 'Keep your camera ready for scenic rocky escarpments and river viewpoints along the road.',
                tags: ['Scenic Transit', 'Intercity Drive', 'Eastern UP Route'],
                isUserPreferenceMatch: false,
                matchBadge: null
            });
        }

        let unvisitedCandidates = cityData.sights.filter((s) => isAttractionInterestMatch(s.category, userInterests) && !isSightVisited(s));
        if (unvisitedCandidates.length === 0) {
            unvisitedCandidates = cityData.sights.filter((s) => !isSightVisited(s));
        }

        const hasStayPlanned = totalDays > 1 && dayNum < totalDays;
        const fitted = fitDailyAttractions({
            cityId: activeCityId,
            availableAttractions: unvisitedCandidates,
            landscapes: userInterests,
            isTransitDay,
            transitMinutes: isTransitDay ? parseDurationMinutes(transitInfo.duration) : 0,
            transitEndCoords: isTransitDay ? cityData.coordinates : null,
            pickupCoordinates: dayNum === 1 ? pickupCoordinates : cityData.coordinates,
            transportType,
            budgetTier,
            travelers: people,
            hasLunch: true,
            hasStay: hasStayPlanned,
            selectedPlace: dayNum === 1 ? normalizedForm.selectedPlace : null,
            originLabel: dayNum === 1 && !isTransitDay
                ? `${pickupLoc.split(' ')[0]} pickup`
                : `${cityData.name.split(' ')[0]} arrival hub`
        });

        fitted.stops.forEach((s, sIdx) => {
            markVisited(s);
            const isMatch = isAttractionInterestMatch(s.category, userInterests);
            activities.push(buildAttractionActivity(s, dayNum, sIdx + 1, cityData, transportType, isMatch));
        });

        const dayEstimatedCost = activities.reduce((sum, act) => sum + (act.estimatedCost || 0), 0);
        cumulativeCost += dayEstimatedCost;

        const dayMainSight = activities.find((a) => a.category !== 'transit') || activities[0];

        itineraryDays.push({
            day: dayNum,
            destination: cityData.name,
            destinationId: activeCityId,
            title: dayNum === 1
                ? `Arrival & Immersion into ${cityData.name.split(' ')[0]}`
                : dayNum === totalDays
                    ? `Grand Finale & Farewell from ${cityData.name.split(' ')[0]}`
                    : `Deep Discovery of ${cityData.name.split(' ')[0]} Circuit`,
            theme: dayMainSight?.categoryLabel || 'Heritage & Sightseeing',
            activities,
            schedule: activities,
            attractionMeta: fitted.recommendationMeta,
            recommendationMeta: fitted.recommendationMeta,
            daySummary: {
                totalDistance: isTransitDay ? `${transitInfo.distanceKm + 20} km (including intercity transit)` : '20–30 km intra-city sightseeing loop',
                totalTravelTime: isTransitDay ? `${transitInfo.duration} transit + 1.5 hrs sightseeing` : '1.5–2 hrs sightseeing transit',
                estimatedDayCost: dayEstimatedCost,
                touristSpotsCovered: activities.filter((a) => a.category !== 'transit').map((a) => a.place)
            }
        });
    }

    const mapRoute = {
        startingLocation: pickupLoc,
        pickupCoordinates,
        circuitSequence: routeCircuitNames,
        circuitWaypoints: uniqueCircuit.map((c, i) => {
            const data = DESTINATION_MASTER[c.id] || DESTINATION_MASTER.banaras;
            return {
                step: i + 1,
                city: data.name,
                cityId: c.id,
                coordinates: data.coordinates,
                image: data.image,
                tagline: data.tagline
            };
        }),
        totalCircuitDistanceKm: itineraryDays.reduce(
            (acc, d) => acc + (d.daySummary.totalDistance.includes('km') ? parseInt(d.daySummary.totalDistance, 10) || 30 : 30),
            0
        )
    };

    const aiGuideContext = {
        systemContext: `Personalized ${totalDays}-Day UP Trip Plan for ${people} travelers (${normalizedForm.groupType}) traveling via ${transportType} on a ${budgetTier} budget. Circuit: ${routeCircuitString}. Interests: ${userInterests.join(', ')}.`,
        quickPrompts: [
            'What is the best time to attend the Ganga Aarti in Varanasi?',
            `What are the must-eat breakfast dishes in ${topCity.name.split(' ')[0]}?`,
            'Are there any special clothing or photography guidelines for temples and waterfalls?',
            `How should we plan our transit from ${routeCircuitNames[0] || 'Varanasi'} to ${routeCircuitNames[1] || 'Prayagraj'}?`
        ],
        culturalTips: [
            'Temple Etiquette: Remove footwear outside and dress in modest breathable cotton clothing.',
            'Waterfall Safety: Keep to designated viewing areas and wear rubber-soled footwear on rock trails.',
            'Bargaining: Friendly negotiation is common in silk bazaars and boat rentals; look for government GI tags.'
        ]
    };

    const groupLabels = {
        single: 'Solo Traveler',
        couple: 'Romantic Couple',
        friends: 'Friends Squad',
        family: 'Family Duo / Vacation'
    };

    const budgetLabels = {
        budget: 'Budget-Friendly (Pocket-Saver Sightseeing & Shared Transit)',
        moderate: 'Standard & Comfortable (Private AC Cab & Guided Tours)',
        luxury: 'Premium & Luxury (VIP Corridors, Luxury Boats & Concierge)'
    };

    const transportLabels = {
        cab: 'Private AC Cab / Self-Drive',
        train: 'Superfast Train / Rail Network',
        bus: 'Bus & Local Shared Autos'
    };

    const interestLabels = userInterests.map((id) => {
        const found = INTEREST_OPTIONS.find((o) => o.id === id);
        return found ? found.label : id;
    });

    const deterministicSignature = JSON.stringify({
        people,
        groupType: normalizedForm.groupType,
        foodPreference,
        totalDays,
        budgetTier,
        transportType,
        pickupLoc,
        pickupCoordinates,
        userInterests,
        focusCity: normalizedForm.focusCity || null,
        selectedPlace: normalizedForm.selectedPlace?.id || normalizedForm.selectedPlace?.name || null
    });

    const tripPlan = {
        id: `tripplan_${stableHash(deterministicSignature)}`,
        summary: {
            travelers: people,
            travelersLabel: `${people} Traveler${people > 1 ? 's' : ''}`,
            groupType: normalizedForm.groupType,
            groupTypeLabel: groupLabels[normalizedForm.groupType] || 'Travelers',
            foodPreference,
            duration: totalDays,
            durationDays: totalDays,
            durationLabel: `${totalDays} Day${totalDays > 1 ? 's' : ''} Circuit`,
            budget: budgetTier,
            budgetTier,
            budgetPerPerson: Math.round(cumulativeCost / people),
            budgetLabel: budgetLabels[budgetTier] || 'Comfortable',
            transport: transportType,
            transportLabel: transportLabels[transportType] || 'Private Cab',
            pickupLocation: pickupLoc,
            pickupCoordinates,
            interests: userInterests,
            interestLabels,
            routeCircuit: routeCircuitNames,
            routeDisplay: routeCircuitString,
            recommendedDestinations: routeCircuitNames,
            routeCircuitString,
            estimatedTotalCost: {
                min: Math.round(cumulativeCost * 0.85),
                max: Math.round(cumulativeCost * 1.15),
                calculatedTotal: cumulativeCost,
                formatted: `₹${(Math.round(cumulativeCost * 0.85)).toLocaleString('en-IN')} – ₹${(Math.round(cumulativeCost * 1.15)).toLocaleString('en-IN')}`
            }
        },
        destinations: routeCircuitNames,
        rankedDestinations: ranked,
        itinerary: itineraryDays,
        foodAndStay: {
            budgetTier,
            foodPreference,
            stays: [],
            foodSpots: []
        },
        mapRoute: {
            ...mapRoute,
            stops: mapRoute.circuitWaypoints
        },
        aiGuideContext
    };

    return applyDefaultMealsAndStays(tripPlan, normalizedForm);
}

/**
 * Pure attraction swapper: replaces one sightseeing activity in a day's itinerary and
 * recalculates all downstream timings, recommendationMeta, Day N-1 stayMeta, map metrics, and costs.
 */
export function swapDayAttractionInTripPlan(currentPlan, dayNumber, currentActivityId, replacementAttraction) {
    if (!currentPlan || !Array.isArray(currentPlan.itinerary) || !replacementAttraction) return currentPlan;

    const targetDay = currentPlan.itinerary.find((d) => d.day === dayNumber);
    if (!targetDay) return currentPlan;

    const cityId = targetDay.destinationId || inferCityIdFromLocation(targetDay.destination);
    const cityData = { id: cityId, ...(DESTINATION_MASTER[cityId] || DESTINATION_MASTER.banaras) };
    const travelers = Math.max(1, Number(currentPlan.summary?.travelers) || 2);
    const budgetTier = normalizeBudgetTier(currentPlan.summary?.budgetTier || currentPlan.summary?.budget || 'moderate');
    const transportType = normalizeTransport(currentPlan.summary?.transport || 'cab');
    const userInterests = currentPlan.summary?.interests || ['spiritual'];
    const actMult = getActivityMultiplier(budgetTier);

    let resolvedCandidate = typeof replacementAttraction === 'string'
        ? cityData.sights.find((s) => s.id === replacementAttraction)
        : (replacementAttraction.candidate || replacementAttraction);

    if (!resolvedCandidate) return currentPlan;

    // Enrich from catalog if replacement only passed partial fields
    const catalogMatch = cityData.sights.find(
        (s) => s.id === getBaseAttractionId(resolvedCandidate.id) || s.place === resolvedCandidate.place
    );
    if (catalogMatch) {
        resolvedCandidate = { ...catalogMatch, ...resolvedCandidate };
    }

    const sightseeingList = (targetDay.activities || []).filter(isSightseeingActivity);
    const sightSlotIndex = sightseeingList.findIndex(
        (a) => a.id === currentActivityId || getBaseAttractionId(a.id) === getBaseAttractionId(currentActivityId)
    );
    if (sightSlotIndex === -1) return currentPlan;

    const isMatch = isAttractionInterestMatch(resolvedCandidate.category, userInterests);
    const baseCost = Number(resolvedCandidate.cost);
    const computedCost = typeof resolvedCandidate.estimatedCost === 'number'
        ? resolvedCandidate.estimatedCost
        : Math.round((Number.isFinite(baseCost) ? baseCost : 0) * actMult * travelers);

    const newActivity = buildAttractionActivity(
        {
            ...resolvedCandidate,
            estimatedDuration: resolvedCandidate.estimatedDuration || resolvedCandidate.duration || '1.5 hrs',
            estimatedCost: computedCost
        },
        dayNumber,
        sightSlotIndex + 1,
        cityData,
        transportType,
        isMatch
    );

    const updatedPlan = {
        ...currentPlan,
        itinerary: currentPlan.itinerary.map((d) => {
            if (d.day !== dayNumber) return d;
            const replacedActivities = (d.activities || []).map((act) => (
                act.id === currentActivityId || getBaseAttractionId(act.id) === getBaseAttractionId(currentActivityId)
                    ? newActivity
                    : act
            ));
            return {
                ...d,
                activities: replacedActivities,
                schedule: replacedActivities
            };
        })
    };

    return recalculateTripPlan(updatedPlan);
}

/**
 * Pure lunch meal updater (set or remove) with full downstream recalculation.
 */
export function updateDayMealInTripPlan(currentPlan, dayNumber, restaurantOrNull) {
    if (!currentPlan || !Array.isArray(currentPlan.itinerary)) return currentPlan;
    const updated = {
        ...currentPlan,
        itinerary: currentPlan.itinerary.map((d) =>
            d.day === dayNumber
                ? {
                    ...d,
                    selectedMeal: restaurantOrNull || null,
                    mealRemovedByUser: restaurantOrNull === null
                }
                : d
        )
    };
    return recalculateTripPlan(updated);
}

/**
 * Pure overnight stay updater (set or remove) with full downstream recalculation.
 */
export function updateDayStayInTripPlan(currentPlan, dayNumber, hotelOrNull) {
    if (!currentPlan || !Array.isArray(currentPlan.itinerary)) return currentPlan;
    const updated = {
        ...currentPlan,
        itinerary: currentPlan.itinerary.map((d) =>
            d.day === dayNumber
                ? {
                    ...d,
                    selectedStay: hotelOrNull || null,
                    stayRemovedByUser: hotelOrNull === null
                }
                : d
        )
    };
    return recalculateTripPlan(updated);
}

export function migrateOrHydrateTripPlan(savedPlan) {
    if (!savedPlan || !Array.isArray(savedPlan.itinerary) || savedPlan.itinerary.length === 0) {
        return savedPlan;
    }
    const existingSummary = savedPlan.summary || {};
    const travelers = Math.max(1, Number(existingSummary.travelers) || 2);
    const budgetTier = normalizeBudgetTier(existingSummary.budgetTier || existingSummary.budget || 'moderate');
    const hydrated = {
        ...savedPlan,
        summary: {
            ...existingSummary,
            travelers,
            travelersLabel: existingSummary.travelersLabel || `${travelers} Traveler${travelers > 1 ? 's' : ''}`,
            groupType: existingSummary.groupType || (travelers === 1 ? 'single' : travelers === 2 ? 'couple' : 'friends'),
            foodPreference: normalizeFoodPreference(existingSummary.foodPreference || 'Any'),
            budgetTier,
            budget: existingSummary.budget || budgetTier,
            transport: normalizeTransport(existingSummary.transport || 'cab'),
            pickupLocation: existingSummary.pickupLocation || 'Varanasi',
            interestLabels: Array.isArray(existingSummary.interestLabels) ? existingSummary.interestLabels : []
        }
    };
    return recalculateTripPlan(hydrated);
}
