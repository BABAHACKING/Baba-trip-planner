const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT_DIR = path.resolve(__dirname, '..');
const HOME_HTML_PATH = path.join(ROOT_DIR, 'public', 'home.html');
const WIZARD_JS_PATH = path.join(ROOT_DIR, 'public', 'js', 'wizard-modal.js');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function createWizardDom(urlPath, savedProfile = null) {
    const html = fs.readFileSync(HOME_HTML_PATH, 'utf8')
        .replace(/<script src="js\/wizard-modal\.js"><\/script>/, '');
    const wizardScript = fs.readFileSync(WIZARD_JS_PATH, 'utf8');

    const dom = new JSDOM(html, {
        url: `http://localhost:3005${urlPath}`,
        runScripts: 'dangerously',
        pretendToBeVisual: true
    });

    if (savedProfile) {
        dom.window.localStorage.setItem('india_tourist_active_profile', JSON.stringify(savedProfile));
    }

    // Prevent JSDOM navigation throw when wizard redirects to /plan
    let redirectedTo = null;
    try {
        Object.defineProperty(dom.window.location, 'href', {
            configurable: true,
            get: () => `http://localhost:3005${urlPath}`,
            set: (val) => {
                redirectedTo = val;
            }
        });
    } catch {
        // Fallback if window.location is non-configurable in JSDOM version
    }

    const scriptEl = dom.window.document.createElement('script');
    scriptEl.textContent = wizardScript;
    dom.window.document.body.appendChild(scriptEl);
    dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));

    await wait(320);
    return { dom, getRedirect: () => redirectedTo };
}

async function run() {
    console.log('=== Wizard Modal DOM & Prefill Flow Tests ===');
    let dom;
    let editDom;
    try {
    // 1. Fresh wizard flow: traveler count rules + food + budget labels + Varanasi pickup
    ({ dom } = await createWizardDom('/home.html?openWizard=true'));
    const doc = dom.window.document;

    // 1 traveler -> ONLY Solo visible
    dom.window.setWizardTravelerCount(1);
    const groupCards = [...doc.querySelectorAll('#wizard-group-options-grid .wizard-option-card')];
    const visibleFor1 = groupCards.filter((c) => !c.classList.contains('is-hidden-option')).map((c) => c.getAttribute('data-group'));
    assert.deepStrictEqual(visibleFor1, ['single'], `Expected only single for 1 traveler, got ${visibleFor1}`);

    // 3 travelers -> Solo and Couple MUST be hidden
    dom.window.setWizardTravelerCount(3);
    const visibleFor3 = groupCards.filter((c) => !c.classList.contains('is-hidden-option')).map((c) => c.getAttribute('data-group'));
    assert.deepStrictEqual(visibleFor3, ['friends', 'family'], `Expected friends & family for 3 travelers, got ${visibleFor3}`);
    assert.ok(!visibleFor3.includes('couple'), 'Couple must not appear for 3 travelers');

    // Set 4 travelers & select Friends Squad
    dom.window.setWizardTravelerCount(4);
    const friendsCard = doc.querySelector('[data-group="friends"]');
    friendsCard.click();
    await wait(300);

    // Step 2: 2 Days
    doc.querySelector('[data-days="2"]').click();
    await wait(300);

    // Step 3: Waterfalls
    doc.querySelector('[data-theme="waterfalls"]').click();
    await wait(300);

    // Step 4: Pure Veg
    doc.querySelector('[data-food="Pure Veg"]').click();
    await wait(300);

    // Verify Step 5 separates Budget preference & daily Planning range from the stop-calculated trip estimate
    const budgetStepText = doc.getElementById('wizard-step-5').textContent;
    assert.ok(budgetStepText.includes('Budget preference'), 'Step 5 must be labeled as Budget preference');
    assert.ok(budgetStepText.includes('Planning range'), 'Step 5 tiers must label per-person/day rates as Planning range');
    assert.ok(budgetStepText.includes('per person / day'), 'Planning range must state per person / day scope');
    assert.ok(budgetStepText.includes('Calculated trip estimate appears after stop selection'), 'Step 5 must explain trip estimate comes from selected stops');
    assert.ok(!budgetStepText.includes('Est. Group Whole Trip'), 'Wizard must not display multiplied Est. Group Whole Trip figure');
    assert.ok(!budgetStepText.includes('₹20,000 – ₹38,400'), 'Wizard must not multiply daily tier range by travelers x days');

    doc.querySelector('[data-budget="moderate"]').click();
    await wait(300);

    // Step 6: Cab
    doc.querySelector('[data-transport="cab"]').click();
    await wait(300);

    // Step 7: Varanasi
    doc.querySelector('[data-pickup="Varanasi"]').click();
    await wait(320);

    const savedProfile = JSON.parse(dom.window.localStorage.getItem('india_tourist_active_profile'));
    assert.ok(savedProfile, 'Saved profile should exist in localStorage');
    assert.strictEqual(savedProfile.formData.people, 4);
    assert.strictEqual(savedProfile.formData.groupType, 'friends');
    assert.strictEqual(savedProfile.formData.days, 2);
    assert.deepStrictEqual(savedProfile.formData.landscapes, ['waterfalls']);
    assert.strictEqual(savedProfile.formData.foodPreference, 'Pure Veg');
    assert.strictEqual(savedProfile.formData.budget, 'moderate');
    assert.strictEqual(savedProfile.formData.transport, 'cab');
    assert.strictEqual(savedProfile.formData.pickupLocation, 'Varanasi');
    console.log('PASS: Traveler count filtering, food preference, dual budget labels & initial save');

    // 2. Edit Questionnaire prefill & changing ONLY pickup to Sonbhadra
    ({ dom: editDom } = await createWizardDom('/home.html?openWizard=true&edit=true', savedProfile));
    const editDoc = editDom.window.document;

    assert.strictEqual(editDoc.getElementById('wizard-people-input').value, '4', 'Edit mode must prefill traveler count = 4');
    assert.ok(editDoc.querySelector('[data-group="friends"]').classList.contains('selected'), 'Friends card must be preselected');
    assert.ok(editDoc.querySelector('[data-days="2"]').classList.contains('selected'), '2 Days must be preselected');
    assert.ok(editDoc.querySelector('[data-theme="waterfalls"]').classList.contains('selected'), 'Waterfalls must be preselected');
    assert.ok(editDoc.querySelector('[data-food="Pure Veg"]').classList.contains('selected'), 'Pure Veg must be preselected');
    assert.ok(editDoc.querySelector('[data-budget="moderate"]').classList.contains('selected'), 'Moderate budget must be preselected');
    assert.ok(editDoc.querySelector('[data-transport="cab"]').classList.contains('selected'), 'Cab must be preselected');
    assert.ok(!editDoc.getElementById('wizard-edit-jump-bar').classList.contains('hidden'), 'Edit jump bar must be visible');

    // Jump straight to Step 7 and change ONLY Pickup to Sonbhadra
    editDom.window.wizardJumpToStep(7);
    editDoc.querySelector('[data-pickup="Sonbhadra"]').click();
    await wait(320);

    const editedProfile = JSON.parse(editDom.window.localStorage.getItem('india_tourist_active_profile'));
    assert.strictEqual(editedProfile.formData.people, 4, 'Edited profile must retain 4 travelers');
    assert.strictEqual(editedProfile.formData.groupType, 'friends', 'Edited profile must retain friends group');
    assert.strictEqual(editedProfile.formData.days, 2, 'Edited profile must retain 2 days');
    assert.deepStrictEqual(editedProfile.formData.landscapes, ['waterfalls'], 'Edited profile must retain waterfalls');
    assert.strictEqual(editedProfile.formData.foodPreference, 'Pure Veg', 'Edited profile must retain Pure Veg');
    assert.strictEqual(editedProfile.formData.budget, 'moderate', 'Edited profile must retain moderate budget');
    assert.strictEqual(editedProfile.formData.transport, 'cab', 'Edited profile must retain cab');
    assert.strictEqual(editedProfile.formData.pickupLocation, 'Sonbhadra', 'Edited profile must update pickup to Sonbhadra');
    console.log('PASS: Edit Questionnaire prefill & changing pickup only to Sonbhadra');
    } finally {
        if (dom) dom.window.close();
        if (editDom) editDom.window.close();
    }
}

run()
    .then(() => process.exit(0))
    .catch((err) => {
        console.error('WIZARD DOM TEST FAILED:', err);
        process.exit(1);
    });
