import { supabase } from '../supabaseClient';

const ERROR_MESSAGES = {
  poll_not_authenticated: 'Нужно войти в сервис.',
  poll_title_required: 'Укажите тему опроса.',
  poll_min_options: 'Нужно минимум два варианта ответа.',
  poll_max_options: 'Можно добавить не больше 10 вариантов.',
  poll_audience_invalid: 'Некорректная аудитория опроса.',
  poll_audience_required: 'Выберите хотя бы одного сотрудника.',
  poll_visibility_invalid: 'Некорректная настройка видимости результатов.',
  poll_forbidden: 'Опрос недоступен или недостаточно прав.',
  poll_revote_disabled: 'Переголосовать в этом опросе нельзя.',
  poll_option_invalid: 'Такой вариант ответа не найден.',
};

export function pollError(error) {
  if (!error) return '';
  const key = String(error.message || '').trim();
  return ERROR_MESSAGES[key] || error.details || key || 'Не удалось выполнить действие.';
}

export async function fetchPolls() {
  const { data, error } = await supabase.rpc('poll_list');
  return { polls: Array.isArray(data) ? data : [], error };
}

export async function fetchPoll(pollId) {
  const { data, error } = await supabase.rpc('poll_get', { p_poll_id: pollId });
  return { poll: data || null, error };
}

export async function createPoll({
  title,
  description,
  options,
  audience,
  userIds,
  showVoters,
  resultsVisibility,
  allowRevote,
}) {
  const { data, error } = await supabase.rpc('poll_create', {
    p_title: title,
    p_description: description || null,
    p_options: options,
    p_audience: audience,
    p_user_ids: audience === 'selected' ? userIds : [],
    p_show_voters: Boolean(showVoters),
    p_results_visibility: resultsVisibility,
    p_allow_revote: Boolean(allowRevote),
  });
  return { pollId: data, error };
}

export async function votePoll(pollId, optionId) {
  return supabase.rpc('poll_vote', { p_poll_id: pollId, p_option_id: optionId });
}

export async function deletePoll(pollId) {
  return supabase.rpc('poll_delete', { p_poll_id: pollId });
}
