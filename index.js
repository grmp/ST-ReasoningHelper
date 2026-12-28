import { eventSource, event_types, saveSettingsDebounced } from '../../../../script.js';
import { extension_settings } from '../../../extensions.js';

const MODULE_NAME = 'reasoning_effort_helper';

// Standard OpenAI reasoning_effort values
const EFFORT_LEVELS = [
    { value: 'none',    label: 'None',    description: 'No reasoning' },
    { value: 'minimal', label: 'Minimal', description: 'Minimal reasoning effort' },
    { value: 'low',     label: 'Low',     description: 'Low reasoning effort' },
    { value: 'medium',  label: 'Medium',  description: 'Medium reasoning effort' },
    { value: 'high',    label: 'High',    description: 'High reasoning effort' },
    { value: 'xhigh',   label: 'XHigh',   description: 'Extra high reasoning effort' },
];

const defaultSettings = {
    // One-shot: applies to the next request only, then auto-clears
    pendingEffort: null,
    // Persistent: applies to every request until changed
    persistentEffort: null,
    persistentEnabled: false,
};

// ---- Settings ----

function loadSettings() {
    if (!extension_settings[MODULE_NAME]) {
        extension_settings[MODULE_NAME] = structuredClone(defaultSettings);
    }
    const settings = extension_settings[MODULE_NAME];
    for (const [key, value] of Object.entries(defaultSettings)) {
        if (settings[key] === undefined) {
            settings[key] = structuredClone(value);
        }
    }
    return settings;
}

function getSettings() {
    return extension_settings[MODULE_NAME];
}

// ---- Injection ----

/**
 * Parses a YAML/JSON string into an object. Returns empty object on failure.
 * SillyTavern stores custom_include_body as YAML, but JSON is valid YAML.
 */
function parseIncludeBody(text) {
    if (!text || typeof text !== 'string' || !text.trim()) return {};
    try {
        const parsed = JSON.parse(text);
        return typeof parsed === 'object' && parsed !== null ? parsed : {};
    } catch {
        // Fall back to simple YAML parsing for key: value pairs
        const result = {};
        for (const line of text.split(/\r?\n/)) {
            const match = line.match(/^(\w+):\s*(.+)$/);
            if (match) {
                let value = match[2].trim();
                if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
                    value = value.slice(1, -1);
                }
                result[match[1]] = value;
            }
        }
        return result;
    }
}

/**
 * Injects reasoning_effort into the request via custom_include_body.
 * This is the only supported injection path for the Custom (OpenAI-compatible)
 * provider - the backend merges custom_include_body into the request body.
 */
eventSource.on(event_types.CHAT_COMPLETION_SETTINGS_READY, (generate_data) => {
    try {
        const settings = getSettings();
        if (!settings) return;

        // Only inject for Custom (OpenAI-compatible) source
        const source = generate_data.chat_completion_source;
        if (source !== 'custom') {
            console.debug(`[${MODULE_NAME}] Skipping: source is '${source}', only 'custom' is supported.`);
            return;
        }

        // Determine which value to inject: pending (one-shot) wins over persistent
        let effort = null;
        let isOneShot = false;

        if (settings.pendingEffort) {
            effort = settings.pendingEffort;
            isOneShot = true;
        } else if (settings.persistentEnabled && settings.persistentEffort) {
            effort = settings.persistentEffort;
        }

        if (!effort) return;

        // Merge into custom_include_body (existing user values are preserved,
        // our reasoning_effort wins on conflict)
        const existing = parseIncludeBody(generate_data.custom_include_body || '');
        const merged = { ...existing, reasoning_effort: effort };
        generate_data.custom_include_body = JSON.stringify(merged, null, 2);

        console.info(`[${MODULE_NAME}] Injected reasoning_effort='${effort}' (${isOneShot ? 'one-shot' : 'persistent'})`);

        // Clear one-shot value after injection
        if (isOneShot) {
            settings.pendingEffort = null;
            saveSettingsDebounced();
            updateInputButton();
            if (typeof toastr !== 'undefined') {
                toastr.success(`Reasoning effort "${effort}" applied to this request.`, 'Reasoning Effort');
            }
        }
    } catch (error) {
        console.warn(`[${MODULE_NAME}] Injection failed:`, error);
    }
});

// ---- UI: Popup ----

/**
 * Opens a popup to select the reasoning effort level.
 */
async function openEffortPopup() {
    const context = SillyTavern.getContext();
    const { callGenericPopup, POPUP_TYPE, POPUP_RESULT } = context;
    const settings = getSettings();
    const currentPending = settings.pendingEffort;
    const currentPersistent = settings.persistentEnabled ? settings.persistentEffort : null;

    // Build the popup content
    const content = document.createElement('div');
    content.className = 'reasoning-helper-popup';

    const oneShotHtml = `
        <div class="rh-section">
            <h4>Next Request (one-shot)</h4>
            <p class="rh-hint">Applies to the next request only, then resets.</p>
            <div class="rh-options">
                ${EFFORT_LEVELS.map(level => `
                    <label class="rh-option">
                        <input type="radio" name="rh_one_shot" value="${level.value}" ${currentPending === level.value ? 'checked' : ''}>
                        <span class="rh-label">${level.label}</span>
                        <span class="rh-desc">${level.description}</span>
                    </label>
                `).join('')}
                <label class="rh-option">
                    <input type="radio" name="rh_one_shot" value="" ${!currentPending ? 'checked' : ''}>
                    <span class="rh-label">Clear</span>
                    <span class="rh-desc">No override for next request</span>
                </label>
            </div>
        </div>
    `;

    const persistentHtml = `
        <div class="rh-section">
            <h4>Persistent</h4>
            <p class="rh-hint">Applies to every request until changed.</p>
            <label class="rh-toggle">
                <input type="checkbox" id="rh_persistent_enabled" ${settings.persistentEnabled ? 'checked' : ''}>
                <span>Enable persistent mode</span>
            </label>
            <div class="rh-options" id="rh_persistent_options" style="${settings.persistentEnabled ? '' : 'opacity: 0.5; pointer-events: none;'}">
                ${EFFORT_LEVELS.map(level => `
                    <label class="rh-option">
                        <input type="radio" name="rh_persistent" value="${level.value}" ${currentPersistent === level.value ? 'checked' : ''}>
                        <span class="rh-label">${level.label}</span>
                        <span class="rh-desc">${level.description}</span>
                    </label>
                `).join('')}
            </div>
        </div>
    `;

    content.innerHTML = oneShotHtml + persistentHtml;

    // Wire up persistent toggle
    const persistentCheckbox = content.querySelector('#rh_persistent_enabled');
    const persistentOptions = content.querySelector('#rh_persistent_options');
    persistentCheckbox.addEventListener('change', () => {
        persistentOptions.style.opacity = persistentCheckbox.checked ? '' : '0.5';
        persistentOptions.style.pointerEvents = persistentCheckbox.checked ? '' : 'none';
    });

    const result = await callGenericPopup(content, POPUP_TYPE.CONFIRM, '', {
        okButton: 'Save',
        cancelButton: 'Cancel',
        wide: true,
    });

    if (result !== POPUP_RESULT.AFFIRMATIVE) return;

    // Read selected values
    const oneShotValue = content.querySelector('input[name="rh_one_shot"]:checked')?.value || null;
    const persistentValue = content.querySelector('input[name="rh_persistent"]:checked')?.value || null;
    const persistentEnabled = persistentCheckbox.checked;

    // Save settings
    settings.pendingEffort = oneShotValue || null;
    settings.persistentEffort = persistentValue || null;
    settings.persistentEnabled = persistentEnabled;
    saveSettingsDebounced();

    updateInputButton();

    // Toast feedback
    if (typeof toastr !== 'undefined') {
        const parts = [];
        if (settings.pendingEffort) parts.push(`Next: ${settings.pendingEffort}`);
        if (settings.persistentEnabled && settings.persistentEffort) parts.push(`Persistent: ${settings.persistentEffort}`);
        if (parts.length) {
            toastr.info(parts.join(' | '), 'Reasoning Effort');
        } else {
            toastr.info('All overrides cleared.', 'Reasoning Effort');
        }
    }
}

// ---- UI: Input Button (quick status) ----

function updateInputButton() {
    const settings = getSettings();
    if (!settings) return;

    const button = document.querySelector('[data-action-id="reasoning_effort_helper:status"]');
    if (!button) return;

    const pending = settings.pendingEffort;
    const persistent = settings.persistentEnabled ? settings.persistentEffort : null;

    let label = 'Reasoning Effort';
    let stateClass = '';

    if (pending) {
        label = `Next: ${pending}`;
        stateClass = 'rh-active-one-shot';
    } else if (persistent) {
        label = `Auto: ${persistent}`;
        stateClass = 'rh-active-persistent';
    }

    button.title = label;
    // Preserve base classes, only toggle state classes
    button.classList.remove('rh-active-one-shot', 'rh-active-persistent');
    if (stateClass) button.classList.add(stateClass);
}

// ---- Init ----

jQuery(async () => {
    loadSettings();

    const context = SillyTavern.getContext();

    // Register wand menu action (extensions menu / puzzle icon)
    context.actions.register('reasoning_effort_helper:menu', {
        place: 'wand',
        label: 'Reasoning Effort',
        icon: 'fa-brain',
        run: () => openEffortPopup(),
    });

    // Register input button (beside chat input) for quick access
    context.actions.register('reasoning_effort_helper:status', {
        place: 'input',
        label: 'Reasoning Effort',
        icon: 'fa-brain',
        run: () => openEffortPopup(),
    });

    updateInputButton();

    // Update button state when settings change
    eventSource.on(event_types.SETTINGS_UPDATED, updateInputButton);

    console.info(`[${MODULE_NAME}] Loaded.`);
});
