const encoder = new TextEncoder();
const idPattern = /^[\p{L}\p{M}\p{N}_-]{1,72}$/u;
export const validId = id => typeof id === 'string' && idPattern.test(id) && id === id.normalize('NFC');

export function normalizePost(input) {
  if (!input || typeof input !== 'object') throw new Error('글을 확인해 주세요.');
  const { id, date } = input;
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const category = typeof input.category === 'string' ? input.category.trim().normalize('NFC') : '';
  const markdown = typeof input.markdown === 'string' ? input.markdown.replace(/\r\n?/g,'\n').trim() : '';
  if (!validId(id)) throw new Error('글 주소에 사용할 파일 이름을 확인해 주세요.');
  if (!title || title.length > 180 || /[\r\n]/.test(title)) throw new Error('제목을 1~180자로 적어 주세요.');
  if (!category || category.length > 32 || /[\r\n]/.test(category)) throw new Error('카테고리를 1~32자로 적어 주세요.');
  if (typeof date !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date) {
    throw new Error('올바른 발행일을 입력해 주세요.');
  }
  if (!markdown || encoder.encode(markdown).length > 128 * 1024) throw new Error('본문이 있는 128KB 이하의 Markdown 파일을 선택해 주세요.');
  return { id, title, category, date, markdown };
}

export function formatSource(post) {
  const { title, category, date, markdown } = post;
  const metadata = { title, category, date };
  if (post.sample === true) metadata.sample = true;
  return '---\n' + JSON.stringify(metadata) + '\n---\n\n' + markdown + '\n';
}

export function parseSource(id, source) {
  const match = /^---\n([^\n]+)\n---\n([\s\S]+)$/.exec(source.replace(/\r\n?/g,'\n'));
  if (!match) throw new Error(id + '.md 파일의 메타데이터 형식이 올바르지 않습니다.');
  const metadata = JSON.parse(match[1]);
  return { ...normalizePost({ ...metadata, id, markdown:match[2] }), sample:metadata.sample === true };
}

export async function revision(post) {
  const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(formatSource(post)));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2,'0')).join('');
}
