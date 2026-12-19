'use strict';

/** 存档序列化（健康模块，回归守护对象）。 */
export function serialize(state) {
  return JSON.stringify(state);
}

/**
 * 存档反序列化：截断/篡改/非对象载荷一律返回 null，不返回半截状态。
 */
export function deserialize(payload) {
  if (typeof payload !== 'string' || payload.length === 0) return null;
  let parsed;
  try {
    parsed = JSON.parse(payload);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  if (parsed.scene !== 'bamboo-grove' || typeof parsed.tick !== 'number') return null;
  if (!parsed.characters || typeof parsed.characters !== 'object') return null;
  for (const id of Object.keys(parsed.characters)) {
    const ch = parsed.characters[id];
    if (!ch || typeof ch.affinity !== 'number' || typeof ch.mood !== 'string'
        || typeof ch.lastInteractionTick !== 'number') return null;
  }
  return parsed;
}
