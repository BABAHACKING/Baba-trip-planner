/**
 * Step-by-Step Trip Wizard Popup Modal (7 Steps)
 * Supports exact traveler count, sensible group filtering, optional food preference,
 * per-person/day + group whole-trip budget clarity, and Edit Questionnaire prefill.
 */

(function () {
  let currentStep = 1;
  const totalSteps = 7;
  let isEditMode = false;

  let wizardFormData = {
    people: 2,
    groupType: 'couple',
    days: 3,
    landscapes: ['waterfalls', 'spiritual'],
    foodPreference: 'Any',
    budget: 'budget',
    transport: 'cab',
    pickupLocation: 'Varanasi'
  };

  function resolveThemeKey(landscapes) {
    if (!Array.isArray(landscapes) || landscapes.length === 0) return 'all';
    if (landscapes.length >= 4) return 'all';
    const first = String(landscapes[0] || '').toLowerCase();
    if (first === 'waterfalls') return 'waterfalls';
    if (first === 'spiritual' || first === 'ghats_culture') return 'spiritual';
    if (first === 'heritage' || first === 'forts') return 'forts';
    return 'all';
  }

  function loadSavedAnswersForPrefill() {
    try {
      const profRaw = localStorage.getItem('india_tourist_active_profile');
      if (profRaw) {
        const prof = JSON.parse(profRaw);
        if (prof && prof.formData) {
          return prof.formData;
        }
      }
      const planRaw = localStorage.getItem('india_tourist_active_trip_plan');
      if (planRaw) {
        const plan = JSON.parse(planRaw);
        if (plan && plan.summary) {
          return {
            people: plan.summary.travelers || 2,
            groupType: plan.summary.groupType || 'couple',
            days: plan.summary.durationDays || plan.summary.duration || 3,
            landscapes: plan.summary.interests || ['waterfalls', 'spiritual'],
            foodPreference: plan.summary.foodPreference || 'Any',
            budget: plan.summary.budgetTier || plan.summary.budget || 'budget',
            transport: plan.summary.transport || 'cab',
            pickupLocation: plan.summary.pickupLocation || 'Varanasi'
          };
        }
      }
    } catch (err) {
      console.warn('Prefill read notice:', err);
    }
    return null;
  }

  function applySensibleGroupOptions(peopleCount) {
    const count = Math.max(1, Math.min(20, parseInt(peopleCount, 10) || 1));
    wizardFormData.people = count;

    const inputEl = document.getElementById('wizard-people-input');
    if (inputEl) inputEl.value = String(count);

    const hintEl = document.getElementById('wizard-people-hint');
    const allowed =
      count === 1
        ? ['single']
        : count === 2
        ? ['couple', 'friends', 'family']
        : ['friends', 'family'];

    if (hintEl) {
      if (count === 1) {
        hintEl.textContent = '1 traveler: Solo option active';
      } else if (count === 2) {
        hintEl.textContent = '2 travelers: Couple, Friends & Family options shown';
      } else {
        hintEl.textContent = count + ' travelers: Friends & Family options shown (Solo/Couple hidden)';
      }
    }

    if (!allowed.includes(wizardFormData.groupType)) {
      wizardFormData.groupType = allowed[0];
    }

    const cards = document.querySelectorAll('#wizard-group-options-grid .wizard-option-card');
    cards.forEach(function (card) {
      const grp = card.getAttribute('data-group');
      if (allowed.includes(grp)) {
        card.classList.remove('is-hidden-option');
      } else {
        card.classList.add('is-hidden-option');
      }
      card.classList.toggle('selected', grp === wizardFormData.groupType);
    });

    const continueBtn = document.getElementById('wizard-step1-continue');
    if (continueBtn) {
      continueBtn.textContent = 'Continue with ' + count + (count === 1 ? ' Traveler' : ' Travelers') + ' →';
    }

    updateBudgetGroupLabels();
  }

  function updateBudgetGroupLabels() {
    const p = Math.max(1, Number(wizardFormData.people) || 2);
    const d = Math.max(1, Number(wizardFormData.days) || 3);
    const spanText = p + (p === 1 ? ' traveler' : ' travelers') + ' · ' + d + (d === 1 ? ' day' : ' days');
    const guideText = 'Planning guide only (' + spanText + ') · Calculated trip estimate appears after stop selection';

    const budgetEl = document.getElementById('wizard-budget-group-budget');
    if (budgetEl) {
      budgetEl.textContent = guideText;
    }

    const modEl = document.getElementById('wizard-budget-group-moderate');
    if (modEl) {
      modEl.textContent = guideText;
    }

    const luxEl = document.getElementById('wizard-budget-group-luxury');
    if (luxEl) {
      luxEl.textContent = guideText;
    }
  }

  function syncAllSelectedCards() {
    applySensibleGroupOptions(wizardFormData.people);

    document.querySelectorAll('#wizard-step-2 .wizard-option-card').forEach(function (c) {
      c.classList.toggle('selected', Number(c.getAttribute('data-days')) === Number(wizardFormData.days));
    });

    const themeKey = resolveThemeKey(wizardFormData.landscapes);
    document.querySelectorAll('#wizard-step-3 .wizard-option-card').forEach(function (c) {
      c.classList.toggle('selected', c.getAttribute('data-theme') === themeKey);
    });

    const foodPref = wizardFormData.foodPreference || 'Any';
    document.querySelectorAll('#wizard-step-4 .wizard-option-card').forEach(function (c) {
      c.classList.toggle('selected', (c.getAttribute('data-food') || '').toLowerCase() === foodPref.toLowerCase());
    });

    document.querySelectorAll('#wizard-step-5 .wizard-option-card').forEach(function (c) {
      c.classList.toggle('selected', c.getAttribute('data-budget') === wizardFormData.budget);
    });

    document.querySelectorAll('#wizard-step-6 .wizard-option-card').forEach(function (c) {
      c.classList.toggle('selected', c.getAttribute('data-transport') === wizardFormData.transport);
    });

    const pNorm = (wizardFormData.pickupLocation || '').toLowerCase();
    document.querySelectorAll('#wizard-step-7 .wizard-option-card').forEach(function (c) {
      const attr = (c.getAttribute('data-pickup') || '').toLowerCase();
      const matched =
        attr === pNorm ||
        (pNorm.includes('prayagraj') && attr.includes('prayagraj')) ||
        (pNorm.includes('sonebhadra') && attr.includes('sonbhadra'));
      c.classList.toggle('selected', matched);
    });

    document.querySelectorAll('.wizard-step-actions-row.prefill-only').forEach(function (row) {
      if (isEditMode) row.classList.remove('hidden');
      else row.classList.add('hidden');
    });

    const jumpBar = document.getElementById('wizard-edit-jump-bar');
    if (jumpBar) {
      if (isEditMode) jumpBar.classList.remove('hidden');
      else jumpBar.classList.add('hidden');
    }
  }

  window.changeWizardTravelerCount = function (delta) {
    const next = Math.max(1, Math.min(20, (parseInt(wizardFormData.people, 10) || 2) + delta));
    applySensibleGroupOptions(next);
  };

  window.setWizardTravelerCount = function (rawVal) {
    const next = Math.max(1, Math.min(20, parseInt(rawVal, 10) || 1));
    applySensibleGroupOptions(next);
  };

  window.wizardJumpToStep = function (stepNum) {
    if (stepNum >= 1 && stepNum <= totalSteps) {
      currentStep = stepNum;
      updateStepView();
    }
  };

  window.wizardContinueFromStep = function (stepIndex) {
    if (stepIndex < totalSteps) {
      currentStep = stepIndex + 1;
      updateStepView();
    } else {
      finishAndGenerateItinerary();
    }
  };

  // Open the modal
  window.openTripWizardModal = function (options) {
    const modal = document.getElementById('trip-wizard-modal');
    if (!modal) return;

    const navRow = document.querySelector('.wizard-modal-nav-row');
    if (navRow) navRow.style.display = '';

    const saved = options && options.prefill ? loadSavedAnswersForPrefill() : null;
    if (saved) {
      isEditMode = true;
      wizardFormData = Object.assign({}, wizardFormData, saved);
    } else if (options && options.preserveCurrent) {
      isEditMode = Boolean(options.editMode);
    } else {
      isEditMode = false;
    }

    currentStep = 1;
    syncAllSelectedCards();
    updateStepView();
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
  };

  // Close the modal
  window.closeTripWizardModal = function () {
    const modal = document.getElementById('trip-wizard-modal');
    if (!modal) return;

    modal.classList.remove('active');
    document.body.style.overflow = '';
  };

  // Navigate back to previous question
  window.wizardGoBack = function () {
    if (currentStep > 1) {
      currentStep--;
      updateStepView();
    }
  };

  // Update visible step, progress bar & back button
  function updateStepView() {
    const progressFill = document.getElementById('wizard-progress-fill');
    const stepBadge = document.getElementById('wizard-step-badge');
    const backBtn = document.getElementById('wizard-back-btn');

    if (progressFill) {
      const pct = (currentStep / totalSteps) * 100;
      progressFill.style.width = pct + '%';
    }

    if (stepBadge) {
      stepBadge.textContent = 'Question ' + currentStep + ' of ' + totalSteps;
    }

    if (backBtn) {
      if (currentStep > 1) backBtn.classList.remove('hidden');
      else backBtn.classList.add('hidden');
    }

    for (let i = 1; i <= totalSteps; i++) {
      const pane = document.getElementById('wizard-step-' + i);
      if (pane) {
        if (i === currentStep) pane.classList.add('active');
        else pane.classList.remove('active');
      }
    }

    document.querySelectorAll('.wizard-jump-pill').forEach(function (pill) {
      pill.classList.toggle('active', Number(pill.getAttribute('data-step')) === currentStep);
    });

    if (currentStep === 5) {
      updateBudgetGroupLabels();
    }

    const genScreen = document.getElementById('wizard-generating-screen');
    if (genScreen) genScreen.classList.remove('active');
  }

  // Handle single option selection with auto-advancement
  window.handleWizardSelect = function (stepIndex, key, value, element) {
    const parentGrid = element.closest('.wizard-options-grid');
    if (parentGrid) {
      parentGrid.querySelectorAll('.wizard-option-card').forEach(function (card) {
        card.classList.remove('selected');
      });
    }
    element.classList.add('selected');

    if (key === 'groupType') {
      wizardFormData.groupType = value;
      // Only adjust default count if current count isn't valid for chosen group type
      const curCount = parseInt(wizardFormData.people, 10) || 2;
      if (value === 'single') wizardFormData.people = 1;
      else if (value === 'couple' && curCount !== 2) wizardFormData.people = 2;
      else if (value === 'friends' && curCount < 2) wizardFormData.people = 4;
      else if (value === 'family' && curCount < 2) wizardFormData.people = 4;
      applySensibleGroupOptions(wizardFormData.people);
    } else if (key === 'days') {
      wizardFormData.days = parseInt(value, 10);
      updateBudgetGroupLabels();
    } else if (key === 'landscapes') {
      if (value === 'all') {
        wizardFormData.landscapes = ['waterfalls', 'spiritual', 'heritage', 'forests_fossils', 'adventure', 'ghats_culture'];
      } else if (value === 'spiritual') {
        wizardFormData.landscapes = ['spiritual', 'ghats_culture'];
      } else if (value === 'forts') {
        wizardFormData.landscapes = ['heritage'];
      } else {
        wizardFormData.landscapes = [value];
      }
    } else if (key === 'foodPreference') {
      wizardFormData.foodPreference = value || 'Any';
    } else if (key === 'budget') {
      wizardFormData.budget = value;
    } else if (key === 'transport') {
      wizardFormData.transport = value;
    } else if (key === 'pickupLocation') {
      wizardFormData.pickupLocation = value;
      // Explicitly switching pickup city should clear stale focusCity/selectedPlace from an earlier session unless anchored
      if (isEditMode) {
        delete wizardFormData.focusCity;
        delete wizardFormData.selectedPlace;
      }
    }

    setTimeout(function () {
      if (stepIndex < totalSteps) {
        currentStep = stepIndex + 1;
        updateStepView();
      } else {
        finishAndGenerateItinerary();
      }
    }, 240);
  };

  function finishAndGenerateItinerary() {
    for (let i = 1; i <= totalSteps; i++) {
      const pane = document.getElementById('wizard-step-' + i);
      if (pane) pane.classList.remove('active');
    }

    const navRow = document.querySelector('.wizard-modal-nav-row');
    if (navRow) navRow.style.display = 'none';
    const jumpBar = document.getElementById('wizard-edit-jump-bar');
    if (jumpBar) jumpBar.classList.add('hidden');

    const genScreen = document.getElementById('wizard-generating-screen');
    if (genScreen) {
      genScreen.classList.add('active');

      const pillsContainer = document.getElementById('wizard-summary-pills');
      if (pillsContainer) {
        const count = Number(wizardFormData.people) || 2;
        const groupLabel =
          wizardFormData.groupType === 'single' ? count + ' Traveler (Solo)' :
          wizardFormData.groupType === 'couple' ? count + ' Travelers (Couple)' :
          wizardFormData.groupType === 'friends' ? count + ' Travelers (Friends)' :
          count + ' Travelers (Family)';

        const daysLabel = wizardFormData.days + (Number(wizardFormData.days) === 1 ? ' Day' : ' Days');
        const foodLabel = 'Food: ' + (wizardFormData.foodPreference || 'Any');
        const budgetLabel = wizardFormData.budget.toUpperCase() + ' Budget Preference';
        const transportLabel =
          wizardFormData.transport === 'cab' ? 'Private Cab' :
          wizardFormData.transport === 'train' ? 'Train' : 'Bus & Transit';

        pillsContainer.innerHTML = `
          <span class="wizard-summary-pill">👥 ${groupLabel}</span>
          <span class="wizard-summary-pill">📅 ${daysLabel}</span>
          <span class="wizard-summary-pill">🍽️ ${foodLabel}</span>
          <span class="wizard-summary-pill">🪙 ${budgetLabel}</span>
          <span class="wizard-summary-pill">🚗 ${transportLabel}</span>
          <span class="wizard-summary-pill">📍 ${wizardFormData.pickupLocation}</span>
        `;
      }
    }

    try {
      const destLookup = {
        'mirzapur': {
          id: 'mirzapur',
          name: 'Mirzapur',
          tagline: 'Cascading Waterfalls, Vindhyavasini Shaktipeeth & Chunar Fort',
          image: '/mirzapur/wyndham-falls/wyndham-falls-1.jpg',
          images: [
            '/mirzapur/wyndham-falls/wyndham-falls-1.jpg',
            '/mirzapur/lakhaniya-dari/lakhaniya-dari-1.jpg',
            '/mirzapur/vindhyavasini/vindhyavasini-1.jpg',
            '/mirzapur/chunar-fort/chunar-fort-2.jpg'
          ],
          scores: { final: 96 },
          matchReasons: ['Premier Waterfall Circuit', 'Vindhya Range Natural Landscapes'],
          highlights: ['Lakhaniya Dari Falls', 'Wyndham Waterfall & Valley', 'Chunar Ancient Stone Fort']
        },
        'banaras': {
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
          scores: { final: 98 },
          matchReasons: ['Sacred Ganga Aarti & Ghats', 'Kashi Vishwanath Jyotirlinga Corridor'],
          highlights: ['Dashashwamedh Ganga Aarti', 'Kashi Vishwanath Corridor', 'Sunrise Boat Cruise']
        },
        'allahabad': {
          id: 'allahabad',
          name: 'Prayagraj (Allahabad)',
          tagline: 'Triveni Sangam, Akbar Fort & Sacred Confluence',
          image: '/prayagraj/akbar-fort/akbar-fort-6.jpg',
          images: [
            '/prayagraj/akbar-fort/akbar-fort-6.jpg',
            '/prayagraj/anand-bhawan-museum/anand-bhawan-museum-1.jpg',
            '/prayagraj/khusro-bagh/khusro-bagh-1.jpg',
            '/prayagraj/bade-hanuman-mandir/bade-hanuman-mandir-1.jpg'
          ],
          scores: { final: 94 },
          matchReasons: ['Sacred Rivers Confluence', 'Colonial & Mughal Grandeur'],
          highlights: ['Triveni Sangam Holy Dip', 'Anand Bhawan Museum', 'Akbar Fort & Bade Hanuman Ji']
        },
        'sonbhadra': {
          id: 'sonbhadra',
          name: 'Sonbhadra',
          tagline: 'Prehistoric Fossils, Ancient Forts & Hidden Waterfalls',
          image: '/sonebhadra/fossils-park/fossils-park-1.jpg',
          images: [
            '/sonebhadra/fossils-park/fossils-park-1.jpg',
            '/sonebhadra/vijaygarh-fort/vijaygarh-fort-1.jpg',
            '/sonebhadra/mukkha-fall/mukkha-fall-1.jpg',
            '/sonebhadra/rihand-dam/rihand-dam-1.jpg'
          ],
          scores: { final: 92 },
          matchReasons: ['Prehistoric Salkhan Fossils', 'Pristine Wilderness & Reservoirs'],
          highlights: ['Salkhan 1.4B-Year Fossil Park', 'Historic Vijaygarh Fort', 'Rihand Dam & Govind Sagar Lake']
        },
        'lucknow': {
          id: 'lucknow',
          name: 'Lucknow',
          tagline: 'City of Nawabs, Grand Imambaras & Awadhi Heritage',
          image: '/lucknow/bara-imambara/bara-imambara-1.jpg',
          images: [
            '/lucknow/bara-imambara/bara-imambara-1.jpg',
            '/lucknow/rumi-darwaza/rumi-darwaza-1.jpg',
            '/lucknow/chota-imambada/chota-imambada-1.jpg',
            '/lucknow/ambedkar-memorial/ambedkar-memorial-1.jpg'
          ],
          scores: { final: 96 },
          matchReasons: ['Awadhi Architectural Wonders', 'Historic Parks & Culinary Culture'],
          highlights: ['Bara Imambara & Bhool Bhulaiya', 'Rumi Darwaza', 'Ambedkar Memorial Park']
        },
        'ayodhya': {
          id: 'ayodhya',
          name: 'Ayodhya',
          tagline: 'Sacred Dham of Shri Ram, Saryu Ghats & Ancient Heritage',
          image: '/ayodhya/ram-janmabhoomi/ram-janmabhoomi-1.jpg',
          images: [
            '/ayodhya/ram-janmabhoomi/ram-janmabhoomi-1.jpg',
            '/ayodhya/hanuman-garhi/hanuman-garhi-1.jpg',
            '/ayodhya/kanak-bhawan/kanak-bhawan-1.jpg',
            '/ayodhya/saryu-ghat/saryu-ghat-1.jpg'
          ],
          scores: { final: 98 },
          matchReasons: ['Supreme Ramayana Pilgrimage', 'Saryu Deepotsav & Ancient Temples'],
          highlights: ['Shree Ram Janmabhoomi Temple', 'Hanuman Garhi Mandir', 'Saryu Ghat Evening Aarti']
        },
        'mathura': {
          id: 'mathura',
          name: 'Mathura & Vrindavan',
          tagline: 'Birthplace of Lord Krishna, Marble Temples & Sacred Ghats',
          image: '/mathura/prem-mandir/prem-mandir-1.jpg',
          images: [
            '/mathura/prem-mandir/prem-mandir-1.jpg',
            '/mathura/krishna-janmasthan/krishna-janmasthan-1.jpg',
            '/mathura/banke-bihari-mandir/banke-bihari-mandir-1.jpg',
            '/mathura/vishram-ghat/vishram-ghat-1.jpg'
          ],
          scores: { final: 97 },
          matchReasons: ['Sacred Braj Bhoomi Circuit', 'Marble Shrines & Yamuna Aarti'],
          highlights: ['Shri Krishna Janmasthan', 'Prem Mandir Night Illumination', 'Vishram Ghat & Banke Bihari']
        }
      };

      const rawLoc = (wizardFormData.focusCity || wizardFormData.pickupLocation || 'banaras').toLowerCase();
      let startKey = 'banaras';
      if (rawLoc.includes('mirzapur')) startKey = 'mirzapur';
      else if (rawLoc.includes('prayagraj') || rawLoc.includes('allahabad')) startKey = 'allahabad';
      else if (rawLoc.includes('sonbhadra') || rawLoc.includes('sonebhadra')) startKey = 'sonbhadra';
      else if (rawLoc.includes('lucknow')) startKey = 'lucknow';
      else if (rawLoc.includes('ayodhya')) startKey = 'ayodhya';
      else if (rawLoc.includes('mathura')) startKey = 'mathura';
      const topPick = destLookup[startKey] || destLookup['banaras'];

      const allRanked = [
        topPick,
        destLookup['banaras'],
        destLookup['mirzapur'],
        destLookup['allahabad'],
        destLookup['sonbhadra']
      ].filter((item, index, self) => self.findIndex(d => d.id === item.id) === index);

      const profile = {
        id: 'up_trip_' + Date.now(),
        createdAt: new Date().toISOString(),
        formData: Object.assign({}, wizardFormData),
        topDestination: topPick,
        rankedDestinations: allRanked
      };

      localStorage.setItem('india_tourist_active_profile', JSON.stringify(profile));

      try {
        const histRaw = localStorage.getItem('india_tourist_profile_history');
        const history = histRaw ? JSON.parse(histRaw) : [];
        const updatedHistory = [profile, ...history.filter(p => p.id !== profile.id)].slice(0, 10);
        localStorage.setItem('india_tourist_profile_history', JSON.stringify(updatedHistory));
      } catch (hErr) {
        console.warn('History save notice:', hErr);
      }

      // Remove old cached plan to force recalculation with fresh parameters
      localStorage.removeItem('india_tourist_active_trip_plan');

      const authToken = localStorage.getItem('india_tourist_auth_token');
      if (authToken) {
        fetch('/api/trips', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + authToken
          },
          body: JSON.stringify(profile),
          keepalive: true
        }).catch(function (syncErr) {
          console.warn('Cloud trip sync skipped:', syncErr);
        });
      }
    } catch (err) {
      console.error('Storage error:', err);
    }

    setTimeout(function () {
      window.location.href = '/plan';
    }, 900);
  }

  document.addEventListener('DOMContentLoaded', function () {
    const modal = document.getElementById('trip-wizard-modal');
    if (modal) {
      modal.addEventListener('click', function (e) {
        if (e.target === modal) {
          window.closeTripWizardModal();
        }
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        window.closeTripWizardModal();
      }
    });

    try {
      const urlParams = new URLSearchParams(window.location.search);
      const editParam = urlParams.get('edit') === 'true';
      const cityParam = (urlParams.get('city') || '').toLowerCase();
      const placeIdParam = urlParams.get('placeId') || '';
      const placeNameParam = urlParams.get('placeName') || '';
      const cityLabelParam = urlParams.get('cityLabel') || '';

      if (editParam) {
        const saved = loadSavedAnswersForPrefill();
        if (saved) {
          wizardFormData = Object.assign({}, wizardFormData, saved);
        }
      }

      if (cityParam || placeNameParam) {
        wizardFormData.focusCity = cityParam;
        const cityMap = {
          varanasi: 'Varanasi',
          prayagraj: 'Prayagraj (Allahabad)',
          mirzapur: 'Mirzapur',
          sonbhadra: 'Sonbhadra',
          sonebhadra: 'Sonbhadra',
          lucknow: 'Lucknow',
          ayodhya: 'Ayodhya',
          mathura: 'Mathura'
        };
        if (cityMap[cityParam]) {
          wizardFormData.pickupLocation = cityMap[cityParam];
        }
        if (placeNameParam) {
          wizardFormData.selectedPlace = {
            id: placeIdParam,
            city: cityParam,
            name: placeNameParam
          };
          const anchor = document.getElementById('wizard-place-anchor');
          if (anchor) {
            anchor.textContent = '🚀 Planning Your Trip Around: ' + placeNameParam + (cityLabelParam ? ' (' + cityLabelParam + ')' : '');
            anchor.classList.add('active');
          }
        }
      }

      syncAllSelectedCards();

      if (urlParams.get('openWizard') === 'true' || urlParams.get('plan') === 'true') {
        setTimeout(function () {
          window.openTripWizardModal({ prefill: editParam, preserveCurrent: Boolean(cityParam || placeNameParam), editMode: editParam });
        }, 250);
      }
    } catch (e) {
      console.warn('URL parse error:', e);
    }
  });
})();
