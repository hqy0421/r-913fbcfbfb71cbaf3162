import { readProject } from '../design/project.mjs';

const storageKey = 'stringbed.workpiece.v1';
export const maxFileBytes = 256 * 1024;

export function fromProjectText(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('工件文件不是有效的 JSON。');
  }
  return readProject(value);
}

export function projectText(project) {
  return JSON.stringify(readProject(project), null, 2) + '\n';
}

export function loadDraft(storage) {
  const value = storage.getItem(storageKey);
  return value === null ? null : fromProjectText(value);
}

export function saveDraft(storage, project) {
  storage.setItem(storageKey, projectText(project));
}
