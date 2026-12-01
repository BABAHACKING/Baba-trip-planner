const GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODELS_URL = 'https://api.groq.com/openai/v1/models';
const GEMINI_GENERATE_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
// Skip audio, TTS, guard, embedding, vision, and qwen models (qwen caps at 1000 OTPM and truncates multi-day JSON)
const NON_CHAT_MODEL_PATTERN = /(whisper|tts|guard|playai|orpheus|embed|vision|qwen)/i;
const GROQ_PREFERRED_TIERS = ['llama-4', 'llama-3', 'llama', 'gpt-oss', 'gemma'];
const MAX_GROQ_MODELS_TO_TRY = 3;
const GEMINI_MAX_OUTPUT_TOKENS = 4096;
const GROQ_LLAMA_MAX_TOKENS = 3000;
const GROQ_QWEN_MAX_TOKENS = 900;

let cachedGroqModelId = null;
let cachedGroqModels = null;

function getMaxTokensForModel(modelName) {
    return String(modelName || '').toLowerCase().includes('qwen')
        ? GROQ_QWEN_MAX_TOKENS
        : GROQ_LLAMA_MAX_TOKENS;
}

function extractJsonFromText(rawText) {
    if (rawText && typeof rawText === 'object') {
        return rawText;
    }
    const text = String(rawText || '').trim();
    if (!text) {
        throw new Error('Empty AI response text.');
    }
    const match = text.match(/\{[\s\S]*\}/);
    const candidate = match ? match[0] : text;
    return JSON.parse(candidate);
}

function resetCachedGroqModel() {
    cachedGroqModelId = null;
    cachedGroqModels = null;
}

function getGroqModelRank(modelId) {
    const lower = String(modelId || '').toLowerCase();
    const tierIndex = GROQ_PREFERRED_TIERS.findIndex((prefix) => lower.includes(prefix));
    return tierIndex >= 0 ? tierIndex : GROQ_PREFERRED_TIERS.length;
}

function rankGroqChatModels(modelsPayload) {
    const rawList = Array.isArray(modelsPayload)
        ? modelsPayload
        : modelsPayload && Array.isArray(modelsPayload.data)
        ? modelsPayload.data
        : [];

    const chatModels = rawList
        .filter((m) => {
            if (!m || typeof m.id !== 'string' || !m.id.trim()) return false;
            if (m.active === false) return false;
            return !NON_CHAT_MODEL_PATTERN.test(m.id);
        })
        .map((m) => m.id.trim());

    const uniqueChatModels = Array.from(new Set(chatModels));
    if (uniqueChatModels.length === 0) {
        return [];
    }

    return uniqueChatModels.sort((a, b) => {
        const rankDiff = getGroqModelRank(a) - getGroqModelRank(b);
        if (rankDiff !== 0) return rankDiff;
        const aBoost = /versatile|70b|maverick|120b|instant/i.test(a) ? 0 : 1;
        const bBoost = /versatile|70b|maverick|120b|instant/i.test(b) ? 0 : 1;
        return aBoost - bBoost;
    });
}

function selectPreferredGroqModel(modelsPayload) {
    const ranked = rankGroqChatModels(modelsPayload);
    return ranked.length > 0 ? ranked[0] : null;
}

async function resolveActiveGroqModel(fetchFn, groqApiKey, forceRefresh = false) {
    if (cachedGroqModelId && Array.isArray(cachedGroqModels) && cachedGroqModels.length > 0 && !forceRefresh) {
        return {
            ok: true,
            model: cachedGroqModelId,
            models: cachedGroqModels
        };
    }

    const modelsRes = await fetchFn(GROQ_MODELS_URL, {
        method: 'GET',
        headers: {
            Authorization: `Bearer ${groqApiKey}`,
            Accept: 'application/json'
        }
    });

    if (!modelsRes.ok) {
        const errText = await modelsRes.text().catch(() => '');
        return {
            ok: false,
            status: modelsRes.status,
            error: `Groq models lookup failed with status ${modelsRes.status}${errText ? `: ${errText}` : ''}`,
            details: errText
        };
    }

    const modelsJson = await modelsRes.json().catch(() => ({}));
    const rankedModels = rankGroqChatModels(modelsJson);

    if (rankedModels.length === 0) {
        return {
            ok: false,
            status: 502,
            error: 'No active non-Qwen chat models available from Groq /openai/v1/models.',
            details: ''
        };
    }

    cachedGroqModels = rankedModels;
    cachedGroqModelId = rankedModels[0];
    return { ok: true, model: cachedGroqModelId, models: cachedGroqModels };
}

async function callGeminiPrimary(fetchFn, geminiApiKey, messages, options = {}) {
    if (!geminiApiKey) {
        return { ok: false, status: 500, error: 'GEMINI_API_KEY is not configured.' };
    }
    try {
        const combinedPrompt = messages.map((m) => m.content).join('\n\n');
        const geminiUrl = `${GEMINI_GENERATE_URL}?key=${encodeURIComponent(geminiApiKey)}`;
        const gemRes = await fetchFn(geminiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: combinedPrompt }] }],
                generationConfig: {
                    temperature: options.temperature ?? 0.4,
                    responseMimeType: 'application/json',
                    maxOutputTokens: options.maxOutputTokens ?? GEMINI_MAX_OUTPUT_TOKENS
                }
            })
        });

        if (!gemRes.ok) {
            const gemErrText = await gemRes.text().catch(() => '');
            console.error(`Gemini 2.5 Flash request failed (${gemRes.status}):`, gemErrText);
            return {
                ok: false,
                status: gemRes.status,
                error: `Gemini API request failed with status ${gemRes.status}${gemErrText ? `: ${gemErrText}` : ''}`,
                details: gemErrText
            };
        }

        const gemJson = await gemRes.json();
        const parts =
            gemJson &&
            Array.isArray(gemJson.candidates) &&
            gemJson.candidates[0] &&
            gemJson.candidates[0].content &&
            Array.isArray(gemJson.candidates[0].content.parts)
                ? gemJson.candidates[0].content.parts
                : [];

        const rawText = parts.map((p) => (p && p.text) || '').join('').trim();
        if (!rawText) {
            return { ok: false, status: 502, error: 'Gemini returned an empty response.' };
        }

        const parsed = extractJsonFromText(rawText);
        return { ok: true, parsed };
    } catch (gemErr) {
        console.error('Gemini 2.5 Flash exception:', gemErr && gemErr.message ? gemErr.message : gemErr);
        return {
            ok: false,
            status: 502,
            error: gemErr && gemErr.message ? gemErr.message : 'Gemini request failed.'
        };
    }
}

async function callGroqFallback(fetchFn, groqApiKey, messages, options = {}) {
    if (!groqApiKey) {
        return {
            ok: false,
            status: 500,
            error: 'GROQ_API_KEY not configured.',
            modelTried: '',
            details: ''
        };
    }

    let groqFailureMessage = '';
    let groqFailureStatus = 502;
    let groqFailureDetails = '';
    let activeModel = '';

    try {
        const modelResolution = await resolveActiveGroqModel(
            fetchFn,
            groqApiKey,
            Boolean(options.bypassModelCache)
        );

        if (!modelResolution.ok) {
            return {
                ok: false,
                status: modelResolution.status || 502,
                error: modelResolution.error,
                modelTried: '',
                details: modelResolution.details || ''
            };
        }

        const requestGroqCompletion = async (modelName) =>
            fetchFn(GROQ_CHAT_COMPLETIONS_URL, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${groqApiKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    model: modelName,
                    temperature: options.temperature ?? 0.4,
                    max_tokens: getMaxTokensForModel(modelName),
                    messages
                })
            });

        let candidateModels = [
            modelResolution.model,
            ...(Array.isArray(modelResolution.models) ? modelResolution.models : []).filter(
                (m) => m !== modelResolution.model
            )
        ].slice(0, MAX_GROQ_MODELS_TO_TRY);

        let groqRes = null;
        let refreshedAfter404 = false;

        for (let i = 0; i < candidateModels.length && i < MAX_GROQ_MODELS_TO_TRY; i++) {
            activeModel = candidateModels[i];
            groqRes = await requestGroqCompletion(activeModel);

            if (groqRes.ok) {
                cachedGroqModelId = activeModel;
                break;
            }

            groqFailureDetails = await groqRes.text().catch(() => '');
            groqFailureStatus = groqRes.status;

            if (groqRes.status === 404 && !refreshedAfter404) {
                refreshedAfter404 = true;
                resetCachedGroqModel();
                const refreshed = await resolveActiveGroqModel(fetchFn, groqApiKey, true);
                if (refreshed.ok && Array.isArray(refreshed.models) && refreshed.models.length > 0) {
                    const nextList = refreshed.models
                        .filter((m) => m !== activeModel)
                        .slice(0, MAX_GROQ_MODELS_TO_TRY - 1);
                    if (nextList.length > 0) {
                        candidateModels = [activeModel, ...nextList];
                        continue;
                    }
                }
                break;
            }

            if (groqRes.status === 429 && i + 1 < candidateModels.length) {
                console.warn(
                    `Groq 429 rate limit on "${activeModel}", retrying with next model "${candidateModels[i + 1]}"`
                );
                continue;
            }

            break;
        }

        if (groqRes && groqRes.ok) {
            const groqJson = await groqRes.json();
            const content =
                groqJson &&
                Array.isArray(groqJson.choices) &&
                groqJson.choices[0] &&
                groqJson.choices[0].message &&
                groqJson.choices[0].message.content;

            if (!content) {
                groqFailureMessage = 'Groq returned an empty itinerary response.';
            } else {
                try {
                    const parsed = extractJsonFromText(content);
                    return { ok: true, parsed, provider: 'groq', model: activeModel };
                } catch (parseErr) {
                    groqFailureMessage = 'Groq returned malformed JSON.';
                    groqFailureDetails = String(content).slice(0, 300);
                }
            }
        } else {
            groqFailureMessage = `Groq API request failed with status ${groqFailureStatus}${groqFailureDetails ? `: ${groqFailureDetails}` : ''}`;
        }
    } catch (groqErr) {
        groqFailureMessage = groqErr && groqErr.message ? groqErr.message : 'Groq request error.';
    }

    return {
        ok: false,
        status: groqFailureStatus,
        error: groqFailureMessage,
        modelTried: activeModel,
        details: groqFailureDetails
    };
}

/**
 * Primary Gemini 2.5 Flash JSON engine (responseMimeType: "application/json", maxOutputTokens: 4096)
 * with automatic fallback to Groq Llama models (max_tokens: 3000, skipping qwen).
 */
async function generateStructuredJsonWithFallback({
    fetchFn,
    geminiApiKey,
    groqApiKey,
    messages,
    bypassModelCache = false,
    temperature = 0.4,
    geminiMaxOutputTokens = GEMINI_MAX_OUTPUT_TOKENS
}) {
    let geminiOutcome = null;

    if (geminiApiKey) {
        geminiOutcome = await callGeminiPrimary(fetchFn, geminiApiKey, messages, {
            temperature,
            maxOutputTokens: geminiMaxOutputTokens
        });

        if (geminiOutcome.ok && geminiOutcome.parsed) {
            return {
                ok: true,
                parsed: geminiOutcome.parsed,
                provider: 'gemini',
                model: 'gemini-2.5-flash'
            };
        }

        if (groqApiKey) {
            console.warn(
                `Gemini 2.5 Flash primary failed (${geminiOutcome.error}); falling back to Groq Llama...`
            );
        }
    }

    if (groqApiKey) {
        const groqOutcome = await callGroqFallback(fetchFn, groqApiKey, messages, {
            bypassModelCache,
            temperature
        });

        if (groqOutcome.ok && groqOutcome.parsed) {
            return groqOutcome;
        }

        const combinedError =
            geminiOutcome && geminiOutcome.error
                ? `${geminiOutcome.error} | ${groqOutcome.error}`
                : groqOutcome.error;

        return {
            ok: false,
            error: combinedError,
            status: groqOutcome.status || (geminiOutcome && geminiOutcome.status) || 502,
            modelTried: groqOutcome.modelTried || 'gemini-2.5-flash',
            details: groqOutcome.details || (geminiOutcome && geminiOutcome.details) || ''
        };
    }

    return {
        ok: false,
        error: (geminiOutcome && geminiOutcome.error) || 'Neither GEMINI_API_KEY nor GROQ_API_KEY is configured.',
        status: (geminiOutcome && geminiOutcome.status) || 502,
        modelTried: 'gemini-2.5-flash',
        details: (geminiOutcome && geminiOutcome.details) || ''
    };
}

module.exports = {
    GROQ_CHAT_COMPLETIONS_URL,
    GROQ_MODELS_URL,
    GEMINI_GENERATE_URL,
    NON_CHAT_MODEL_PATTERN,
    GROQ_PREFERRED_TIERS,
    MAX_GROQ_MODELS_TO_TRY,
    GEMINI_MAX_OUTPUT_TOKENS,
    GROQ_LLAMA_MAX_TOKENS,
    GROQ_QWEN_MAX_TOKENS,
    getMaxTokensForModel,
    extractJsonFromText,
    resetCachedGroqModel,
    rankGroqChatModels,
    selectPreferredGroqModel,
    resolveActiveGroqModel,
    callGeminiPrimary,
    callGeminiFallback: callGeminiPrimary,
    callGroqFallback,
    generateStructuredJsonWithFallback
};
