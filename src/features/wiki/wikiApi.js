/**
 * wikiApi.js — доступ к Вики через Supabase.
 *
 * Все операции чтения идут под RLS. Изменения страниц — через RPC,
 * чтобы сервер атомарно обновлял страницу, версию, ссылки и collab-состояние.
 */
import { supabase } from '../../supabaseClient';
import { makeExcerpt, markdownToPlain } from './markdown';

const PAGE_FIELDS = [
  'id',
  'space_id',
  'project_id',
  'parent_id',
  'title',
  'kind',
  'status',
  'excerpt',
  'labels',
  'icon',
  'author_id',
  'last_editor_id',
  'version',
  'sort_order',
  'is_pinned',
  'created_at',
  'updated_at',
  'archived_at',
  'deleted_at',
  'delete_batch',
  'visibility',
  'share_enabled',
  'share_token',
].join(',');

const MISSING_CODES = new Set(['42P01', '42703', 'PGRST202', 'PGRST205']);

export function isWikiMissing(error) {
  if (!error) return false;
  if (MISSING_CODES.has(String(error.code))) return true;
  const message = String(error.message || '');
  return /does not exist|schema cache|Could not find the (table|function)/i.test(message);
}

export function wikiErrorText(error) {
  if (!error) return '';
  if (isWikiMissing(error)) {
    return 'Вики ещё не установлена в базе. Примените миграцию supabase/migrations/067_wiki.sql.';
  }
  const code = String(error.code || '');
  if (code === '42501') return 'Недостаточно прав для этого действия.';
  if (code === 'P0002') return 'Запись не найдена — возможно, её уже удалили.';
  if (code === '22023') return 'Некорректные данные операции.';
  if (code === '23505') return 'Такая запись уже существует.';
  return error.message || 'Не удалось выполнить действие.';
}

function unwrap(data) {
  return Array.isArray(data) ? data[0] : data;
}

function normalizePage(row) {
  if (!row) return null;
  return {
    ...row,
    labels: Array.isArray(row.labels) ? row.labels : [],
    content_md: row.content_md ?? '',
    content_text: row.content_text ?? '',
    excerpt: row.excerpt ?? '',
    visibility: row.visibility === 'restricted' ? 'restricted' : 'space',
  };
}

export async function ensureSpace(projectId = null) {
  const { data, error } = await supabase.rpc('wiki_ensure_space', {
    p_project: projectId || null,
  });
  return { space: unwrap(data), error };
}

export async function fetchSpaces() {
  const { data, error } = await supabase
    .from('wiki_spaces')
    .select('*')
    .order('created_at', { ascending: true });
  return { spaces: Array.isArray(data) ? data : [], error };
}

export async function fetchPageSummaries(projectId = null, allProjects = false) {
  const teamQuery = supabase
    .from('wiki_pages')
    .select(PAGE_FIELDS)
    .is('project_id', null)
    .is('deleted_at', null)
    .order('sort_order', { ascending: true })
    .limit(1000);

  const projectQuery = allProjects
    ? supabase
        .from('wiki_pages')
        .select(PAGE_FIELDS)
        .is('deleted_at', null)
        .order('sort_order', { ascending: true })
        .limit(2000)
    : projectId
      ? supabase
          .from('wiki_pages')
          .select(PAGE_FIELDS)
          .eq('project_id', projectId)
          .is('deleted_at', null)
          .order('sort_order', { ascending: true })
          .limit(1000)
      : Promise.resolve({ data: [], error: null });

  const [team, project] = await Promise.all([teamQuery, projectQuery]);
  const error = team.error || project.error;
  const rows = [...(team.data ?? []), ...(project.data ?? [])];
  const seen = new Set();
  return {
    pages: rows.filter((row) => {
      if (seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    }),
    error,
  };
}

export async function fetchPage(pageId) {
  const { data, error } = await supabase
    .from('wiki_pages')
    .select('*')
    .eq('id', pageId)
    .is('deleted_at', null)
    .maybeSingle();
  return { page: normalizePage(data), error };
}

export async function fetchPageSummary(pageId) {
  const { data, error } = await supabase
    .from('wiki_pages')
    .select(PAGE_FIELDS)
    .eq('id', pageId)
    .is('deleted_at', null)
    .maybeSingle();
  return { page: normalizePage(data), error };
}

export async function fetchVersions(pageId) {
  const { data, error } = await supabase
    .from('wiki_page_versions')
    .select('id,page_id,version,title,summary,source,author_id,word_count,created_at')
    .eq('page_id', pageId)
    .order('version', { ascending: false })
    .limit(200);
  return { versions: Array.isArray(data) ? data : [], error };
}

export async function fetchVersion(versionId) {
  const { data, error } = await supabase
    .from('wiki_page_versions')
    .select('*')
    .eq('id', versionId)
    .maybeSingle();
  return { version: data, error };
}

export async function fetchComments(pageId) {
  const { data, error } = await supabase
    .from('wiki_comments')
    .select('*')
    .eq('page_id', pageId)
    .is('deleted_at', null)
    .order('created_at', { ascending: true });
  return { comments: Array.isArray(data) ? data : [], error };
}

export async function addComment({
  pageId,
  authorId,
  body,
  parentId = null,
  quote = '',
  anchorPrefix = '',
  anchorSuffix = '',
  anchorOccurrence = 1,
}) {
  const text = String(body || '').trim();
  if (!text) return { error: null, skipped: true };
  const { data, error } = await supabase
    .from('wiki_comments')
    .insert({
      page_id: pageId,
      parent_id: parentId,
      author_id: authorId,
      body_md: text,
      body_text: markdownToPlain(text),
      quote,
      anchor_prefix: anchorPrefix,
      anchor_suffix: anchorSuffix,
      anchor_occurrence: anchorOccurrence,
    })
    .select()
    .maybeSingle();
  return { comment: data, error };
}

export async function updateComment({ commentId, body }) {
  const text = String(body || '').trim();
  const { data, error } = await supabase
    .from('wiki_comments')
    .update({
      body_md: text,
      body_text: markdownToPlain(text),
      updated_at: new Date().toISOString(),
    })
    .eq('id', commentId)
    .select()
    .maybeSingle();
  return { comment: data, error };
}

export async function setCommentResolved({ commentId, resolved, userId }) {
  const { data, error } = await supabase
    .from('wiki_comments')
    .update({
      resolved_at: resolved ? new Date().toISOString() : null,
      resolved_by: resolved ? userId : null,
    })
    .eq('id', commentId)
    .select()
    .maybeSingle();
  return { comment: data, error };
}

export async function deleteComment(commentId) {
  const { error } = await supabase
    .from('wiki_comments')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', commentId);
  return { error };
}

export async function fetchWatchers(pageId) {
  const { data, error } = await supabase
    .from('wiki_page_watchers')
    .select('user_id')
    .eq('page_id', pageId);
  return { watchers: Array.isArray(data) ? data.map((row) => row.user_id) : [], error };
}

export async function toggleWatch({ pageId, userId, watched }) {
  if (watched) {
    const { error } = await supabase
      .from('wiki_page_watchers')
      .delete()
      .eq('page_id', pageId)
      .eq('user_id', userId);
    return { watched: false, error };
  }
  const { error } = await supabase
    .from('wiki_page_watchers')
    .insert({ page_id: pageId, user_id: userId });
  return { watched: true, error };
}

export async function fetchFavorites(userId) {
  const { data, error } = await supabase
    .from('wiki_favorites')
    .select('page_id')
    .eq('user_id', userId);
  return { favorites: new Set(Array.isArray(data) ? data.map((row) => row.page_id) : []), error };
}

export async function toggleFavorite({ pageId, userId, favorite }) {
  if (favorite) {
    const { error } = await supabase
      .from('wiki_favorites')
      .delete()
      .eq('page_id', pageId)
      .eq('user_id', userId);
    return { favorite: false, error };
  }
  const { error } = await supabase
    .from('wiki_favorites')
    .insert({ page_id: pageId, user_id: userId });
  return { favorite: true, error };
}

export async function fetchLinks(pageId) {
  const [outgoing, incoming] = await Promise.all([
    supabase
      .from('wiki_links')
      .select('id,target_page_id,target_title')
      .eq('source_page_id', pageId),
    supabase
      .from('wiki_links')
      .select('id,source_page_id,target_title')
      .eq('target_page_id', pageId),
  ]);

  const error = outgoing.error || incoming.error;
  const sourceIds = [...new Set((incoming.data ?? []).map((row) => row.source_page_id))];
  const targetIds = [...new Set((outgoing.data ?? []).map((row) => row.target_page_id).filter(Boolean))];
  const ids = [...new Set([...sourceIds, ...targetIds])];
  let pages = [];
  if (ids.length > 0) {
    const result = await supabase
      .from('wiki_pages')
      .select('id,title,status,kind')
      .in('id', ids);
    pages = result.data ?? [];
  }
  const pageById = new Map(pages.map((page) => [page.id, page]));
  return {
    outgoing: (outgoing.data ?? []).map((row) => ({
      ...row,
      page: row.target_page_id ? pageById.get(row.target_page_id) || null : null,
    })),
    incoming: (incoming.data ?? []).map((row) => ({
      ...row,
      page: pageById.get(row.source_page_id) || null,
    })),
    error,
  };
}

export async function fetchTemplates(spaceId) {
  const queries = [
    supabase.from('wiki_templates').select('*').is('space_id', null).order('name'),
  ];
  if (spaceId) {
    queries.push(
      supabase.from('wiki_templates').select('*').eq('space_id', spaceId).order('name'),
    );
  }
  const results = await Promise.all(queries);
  const error = results.find((result) => result.error)?.error || null;
  return {
    templates: results.flatMap((result) => result.data ?? []),
    error,
  };
}

export async function saveTemplate({ spaceId, name, description, kind, content, icon = 'file-text' }) {
  const { data, error } = await supabase
    .from('wiki_templates')
    .insert({
      space_id: spaceId,
      name: String(name || '').trim() || 'Шаблон',
      description: String(description || '').trim(),
      kind,
      content_md: content,
      icon,
    })
    .select()
    .maybeSingle();
  return { template: data, error };
}

export async function createPage({
  spaceId,
  parentId = null,
  title,
  kind = 'article',
  content = '',
  status = 'draft',
  labels = [],
  icon = null,
}) {
  const { data, error } = await supabase.rpc('wiki_create_page', {
    p_space: spaceId,
    p_parent: parentId,
    p_title: title,
    p_kind: kind,
    p_content: content,
    p_status: status,
    p_labels: labels,
    p_icon: icon,
  });
  return { page: normalizePage(unwrap(data)), error };
}

export async function importPage({
  spaceId,
  parentId = null,
  title,
  kind = 'article',
  content = '',
  status = 'published',
  labels = [],
  sourceName = '',
}) {
  const { data, error } = await supabase.rpc('wiki_import_page', {
    p_space: spaceId,
    p_parent: parentId,
    p_title: title,
    p_kind: kind,
    p_content: content,
    p_status: status,
    p_labels: labels,
    p_source_name: sourceName,
  });
  return { page: normalizePage(unwrap(data)), error };
}

export async function savePage({
  pageId,
  title,
  content,
  plain = null,
  labels = null,
  summary = '',
  collab = null,
  status = null,
}) {
  const { data, error } = await supabase.rpc('wiki_save_page', {
    p_page: pageId,
    p_title: title,
    p_content: content,
    p_plain: plain ?? markdownToPlain(content),
    p_labels: labels,
    p_summary: summary,
    p_collab: collab,
    p_status: status,
  });
  return {
    page: normalizePage(data?.page),
    version: data?.version ?? null,
    error,
  };
}

export async function autosavePage({
  pageId,
  title,
  content,
  plain = null,
  collab = null,
  labels = null,
}) {
  const { data, error } = await supabase.rpc('wiki_autosave_page', {
    p_page: pageId,
    p_title: title,
    p_content: content,
    p_plain: plain ?? markdownToPlain(content),
    p_collab: collab,
    p_labels: labels,
  });
  return { data, error };
}

export async function movePage({ pageId, parentId = null, position = null }) {
  const { error } = await supabase.rpc('wiki_move_page', {
    p_page: pageId,
    p_parent: parentId,
    p_position: position,
  });
  return { error };
}

export async function setPageMeta({ pageId, icon = null, pinned = null, status = null }) {
  const { error } = await supabase.rpc('wiki_set_page_meta', {
    p_page: pageId,
    p_icon: icon,
    p_pinned: pinned,
    p_status: status,
  });
  return { error };
}

export async function duplicatePage(pageId) {
  const { data, error } = await supabase.rpc('wiki_duplicate_page', { p_page: pageId });
  return { page: normalizePage(unwrap(data)), error };
}

export async function archivePage(pageId, archived = true) {
  const { error } = await supabase.rpc('wiki_archive_page', {
    p_page: pageId,
    p_archived: archived,
  });
  return { error };
}

export async function deletePage(pageId) {
  const { data, error } = await supabase.rpc('wiki_delete_page', { p_page: pageId });
  return { batch: data, error };
}

export async function restorePage(pageId) {
  const { error } = await supabase.rpc('wiki_restore_page', { p_page: pageId });
  return { error };
}

export async function purgePage(pageId) {
  const { error } = await supabase.rpc('wiki_purge_page', { p_page: pageId });
  return { error };
}

export async function restoreVersion(versionId) {
  const { data, error } = await supabase.rpc('wiki_restore_version', { p_version: versionId });
  return { page: normalizePage(unwrap(data)), error };
}

export async function searchPages(query, projectId = null, limit = 30) {
  const { data, error } = await supabase.rpc('wiki_search', {
    p_query: query,
    p_project: projectId || null,
    p_limit: limit,
  });
  return { results: Array.isArray(data) ? data : [], error };
}

export async function fetchTrash(projectId = null) {
  const teamQuery = supabase
    .from('wiki_pages')
    .select(PAGE_FIELDS)
    .is('project_id', null)
    .not('deleted_at', 'is', null)
    .order('deleted_at', { ascending: false })
    .limit(200);
  const projectQuery = projectId
    ? supabase
        .from('wiki_pages')
        .select(PAGE_FIELDS)
        .eq('project_id', projectId)
        .not('deleted_at', 'is', null)
        .order('deleted_at', { ascending: false })
        .limit(200)
    : Promise.resolve({ data: [], error: null });
  const [team, project] = await Promise.all([teamQuery, projectQuery]);
  return {
    pages: [...(team.data ?? []), ...(project.data ?? [])],
    error: team.error || project.error,
  };
}

export async function updateSpace({ spaceId, name, description }) {
  const { data, error } = await supabase
    .from('wiki_spaces')
    .update({
      name: String(name || '').trim() || 'Вики',
      description: String(description || ''),
      updated_at: new Date().toISOString(),
    })
    .eq('id', spaceId)
    .select()
    .maybeSingle();
  return { space: data, error };
}

// ------------------------------------------------------------
// Вложения
// ------------------------------------------------------------
export async function fetchPageAttachments(pageId) {
  const { data, error } = await supabase
    .from('wiki_page_attachments')
    .select('*')
    .eq('page_id', pageId)
    .order('created_at', { ascending: true });
  return { attachments: Array.isArray(data) ? data : [], error };
}

export async function getAttachmentUrls(attachments = [], expiresIn = 3600) {
  const paths = attachments.map((item) => item.storage_path).filter(Boolean);
  if (paths.length === 0) return { urls: new Map(), error: null };
  const { data, error } = await supabase.storage
    .from('wiki-files')
    .createSignedUrls(paths, expiresIn);
  const urls = new Map();
  (data ?? []).forEach((item) => {
    if (item?.path && item.signedUrl) urls.set(item.path, item.signedUrl);
  });
  return { urls, error };
}

export async function uploadAttachment({ pageId, file, userId }) {
  if (!pageId || !file || !userId) return { error: new Error('Нет файла или страницы') };
  if (file.size > 25 * 1024 * 1024) return { error: new Error('Файл больше 25 МБ') };
  const extension = (String(file.name).match(/\.([a-z0-9]+)$/i)?.[1] || 'bin').toLowerCase();
  const safeName = String(file.name || 'file')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .slice(0, 120);
  const path = `${pageId}/${userId}/${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await supabase.storage
    .from('wiki-files')
    .upload(path, file, {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    });
  if (uploadError) return { error: uploadError };

  const { data, error } = await supabase
    .from('wiki_page_attachments')
    .insert({
      page_id: pageId,
      storage_path: path,
      file_name: safeName || file.name,
      mime_type: file.type || 'application/octet-stream',
      size_bytes: file.size || 0,
      uploaded_by: userId,
    })
    .select()
    .maybeSingle();

  if (error) {
    await supabase.storage.from('wiki-files').remove([path]);
    return { error };
  }
  return { attachment: data, error: null };
}

export async function deleteAttachment(attachment) {
  if (!attachment?.id) return { error: null };
  const { error: storageError } = await supabase.storage
    .from('wiki-files')
    .remove([attachment.storage_path]);
  const { error } = await supabase
    .from('wiki_page_attachments')
    .delete()
    .eq('id', attachment.id);
  return { error: error || storageError };
}

// ------------------------------------------------------------
// Доступ к странице и гостевые ссылки
// ------------------------------------------------------------
export async function fetchPageAccess(pageId) {
  const { data, error } = await supabase
    .from('wiki_page_access')
    .select('user_id')
    .eq('page_id', pageId);
  return {
    userIds: Array.isArray(data) ? data.map((row) => row.user_id) : [],
    error,
  };
}

export async function setPageVisibility({ pageId, visibility, userIds = [] }) {
  const { data, error } = await supabase.rpc('wiki_set_page_visibility', {
    p_page: pageId,
    p_visibility: visibility,
    p_user_ids: userIds,
  });
  return {
    page: normalizePage(data?.page),
    userIds: Array.isArray(data?.user_ids) ? data.user_ids : [],
    error,
  };
}

export async function sharePage({ pageId, enabled, token = null }) {
  const { data, error } = await supabase.rpc('wiki_share_page', {
    p_page: pageId,
    p_enabled: enabled,
    p_token: token,
  });
  return {
    enabled: data?.enabled === true,
    token: data?.token ?? null,
    page: normalizePage(data?.page),
    error,
  };
}

export async function fetchPublicPage(token) {
  const { data, error } = await supabase.rpc('wiki_public_page', {
    p_token: token,
  });
  return { page: data || null, error };
}

export function pagePlainText(content) {
  return markdownToPlain(content);
}

export function buildExcerpt(content) {
  return makeExcerpt(content);
}
