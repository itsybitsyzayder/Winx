// Persistent Global Personalization Settings & Global Custom Instructions service (Phase 9).
// Every operation requires verified `userId` from `req.user.id` (never client-supplied)
// because the backend Supabase service-role client bypasses PostgreSQL RLS.
import { getSupabase } from '../../config/supabase.js';
import {
  DEFAULT_GLOBAL_INSTRUCTIONS,
  DEFAULT_PERSONALIZATION_SETTINGS,
  PersonalizationError,
  validateGlobalInstructionsText,
  validatePersonalizationUpdates,
} from './personalizationConstants.js';

function handleDbError(error, fallbackMessage) {
  if (!error) return;
  if (error.code === '42P01' || error.code === '42703') {
    throw new PersonalizationError(
      'Personalization tables are not initialized yet. Apply supabase/migrations/0008_personalization_and_instructions.sql.',
      { status: 503, code: 'SCHEMA_NOT_READY' },
    );
  }
  throw new PersonalizationError(fallbackMessage, { status: 500, code: 'DATABASE_ERROR' });
}

export function createPersonalizationService({ getClient = () => getSupabase() } = {}) {
  function requireClient() {
    try {
      return getClient();
    } catch {
      throw new PersonalizationError('Database service is not configured on the server.', {
        status: 503,
        code: 'DATABASE_NOT_CONFIGURED',
      });
    }
  }

  async function getPersonalizationSettings({ userId }) {
    const supabase = requireClient();
    const { data, error } = await supabase
      .from('user_personalization_settings')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    handleDbError(error, 'Unable to load personalization settings.');

    if (!data) {
      return {
        id: null,
        user_id: userId,
        ...DEFAULT_PERSONALIZATION_SETTINGS,
        created_at: null,
        updated_at: null,
      };
    }
    return data;
  }

  async function updatePersonalizationSettings({ userId, updates }) {
    const supabase = requireClient();
    const patch = validatePersonalizationUpdates(updates);
    const existing = await getPersonalizationSettings({ userId });

    const nextRow = {
      user_id: userId,
      preferred_language:
        patch.preferred_language !== undefined
          ? patch.preferred_language
          : existing.preferred_language,
      response_length:
        patch.response_length !== undefined ? patch.response_length : existing.response_length,
      communication_style:
        patch.communication_style !== undefined
          ? patch.communication_style
          : existing.communication_style,
      response_tone:
        patch.response_tone !== undefined ? patch.response_tone : existing.response_tone,
      formatting_preference:
        patch.formatting_preference !== undefined
          ? patch.formatting_preference
          : existing.formatting_preference,
      explanation_detail:
        patch.explanation_detail !== undefined
          ? patch.explanation_detail
          : existing.explanation_detail,
      technical_language_preference:
        patch.technical_language_preference !== undefined
          ? patch.technical_language_preference
          : existing.technical_language_preference,
      metadata: patch.metadata !== undefined ? patch.metadata : existing.metadata ?? {},
      updated_at: new Date().toISOString(),
    };

    if (existing.id) {
      const { data, error } = await supabase
        .from('user_personalization_settings')
        .update(nextRow)
        .eq('user_id', userId)
        .select('*')
        .single();
      handleDbError(error, 'Unable to save personalization settings.');
      return data;
    }

    const { data, error } = await supabase
      .from('user_personalization_settings')
      .insert(nextRow)
      .select('*')
      .single();
    handleDbError(error, 'Unable to create personalization settings.');
    return data;
  }

  async function getGlobalInstructions({ userId }) {
    const supabase = requireClient();
    const { data, error } = await supabase
      .from('user_custom_instructions')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    handleDbError(error, 'Unable to load global custom instructions.');

    if (!data) {
      return {
        id: null,
        user_id: userId,
        ...DEFAULT_GLOBAL_INSTRUCTIONS,
        created_at: null,
        updated_at: null,
      };
    }
    return data;
  }

  async function setGlobalInstructions({ userId, instructions, isEnabled = true, metadata = {} }) {
    const supabase = requireClient();
    const cleanText = validateGlobalInstructionsText(instructions);
    const enabled = typeof isEnabled === 'boolean' ? isEnabled : true;
    const existing = await getGlobalInstructions({ userId });

    const nextRow = {
      user_id: userId,
      instructions: cleanText,
      is_enabled: enabled,
      metadata: metadata && typeof metadata === 'object' ? metadata : existing.metadata ?? {},
      updated_at: new Date().toISOString(),
    };

    if (existing.id) {
      const { data, error } = await supabase
        .from('user_custom_instructions')
        .update(nextRow)
        .eq('user_id', userId)
        .select('*')
        .single();
      handleDbError(error, 'Unable to update global custom instructions.');
      return data;
    }

    const { data, error } = await supabase
      .from('user_custom_instructions')
      .insert(nextRow)
      .select('*')
      .single();
    handleDbError(error, 'Unable to save global custom instructions.');
    return data;
  }

  async function updateGlobalInstructions({ userId, instructions, isEnabled, metadata }) {
    if (instructions === undefined && isEnabled === undefined && metadata === undefined) {
      throw new PersonalizationError('At least one field (instructions or isEnabled) is required.', {
        status: 400,
        code: 'EMPTY_UPDATE',
      });
    }
    if (isEnabled !== undefined && typeof isEnabled !== 'boolean') {
      throw new PersonalizationError('isEnabled must be a boolean.', {
        status: 400,
        code: 'INVALID_BOOLEAN',
      });
    }

    const existing = await getGlobalInstructions({ userId });
    return setGlobalInstructions({
      userId,
      instructions: instructions !== undefined ? instructions : existing.instructions,
      isEnabled: isEnabled !== undefined ? isEnabled : existing.is_enabled,
      metadata: metadata !== undefined ? metadata : existing.metadata,
    });
  }

  async function deleteGlobalInstructions({ userId }) {
    const supabase = requireClient();
    const existing = await getGlobalInstructions({ userId });
    if (!existing.id) {
      return {
        cleared: true,
        instructions: '',
        is_enabled: false,
      };
    }

    const { error } = await supabase
      .from('user_custom_instructions')
      .update({
        instructions: '',
        is_enabled: false,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId);

    handleDbError(error, 'Unable to clear global custom instructions.');
    return {
      cleared: true,
      instructions: '',
      is_enabled: false,
    };
  }

  return {
    getPersonalizationSettings,
    updatePersonalizationSettings,
    getGlobalInstructions,
    setGlobalInstructions,
    updateGlobalInstructions,
    deleteGlobalInstructions,
  };
}

export const defaultPersonalizationService = createPersonalizationService();
