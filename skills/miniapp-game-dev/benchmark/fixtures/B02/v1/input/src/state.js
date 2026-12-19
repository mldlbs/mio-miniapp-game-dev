'use strict';

/**
 * 构造竹林相遇的初始状态（健康模块，回归守护对象）。
 * 纯函数：不 mutate 入参；返回全新 state。
 * @param {string[]} characterIds 角色 ID 列表，如 ['bibi','bobo']
 */
export function createInitialState(characterIds) {
  const characters = {};
  for (const id of characterIds) {
    characters[id] = { affinity: 0, mood: 'neutral', lastInteractionTick: -1 };
  }
  return { scene: 'bamboo-grove', tick: 0, characters };
}

/** 查询角色；不存在返回 null。 */
export function getCharacter(state, characterId) {
  if (!state || !state.characters) return null;
  return Object.prototype.hasOwnProperty.call(state.characters, characterId)
    ? state.characters[characterId]
    : null;
}

/** 推进全局 tick，返回新 state，不改原 state。 */
export function advanceTick(state) {
  return { ...state, tick: state.tick + 1 };
}
