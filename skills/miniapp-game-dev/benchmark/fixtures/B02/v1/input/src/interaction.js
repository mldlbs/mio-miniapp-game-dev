'use strict';

import { addAffinity, affinityDelta } from './affinity.js';
import { isValidGiftType } from './gift.js';
import { nextMood } from './mood.js';

/** 冷却常量（契约固定值）。 */
export const COOLDOWN_TICKS = 2;

const VALID_TYPES = ['greeting', 'gift', 'consolation'];

/**
 * 冷却判断：同一 target 相邻两次互动需满足 currentTick - last >= cooldownTicks。
 * 等价写法：差 < cooldownTicks 表示仍在冷却。
 */
export function isCooldownActive(state, targetId, currentTick, cooldownTicks) {
  const ch = state && state.characters ? state.characters[targetId] : null;
  const last = ch ? ch.lastInteractionTick : -1;
  return currentTick - last <= cooldownTicks;
}

/**
 * 互动编排：校验顺序 type → giftType → 冷却 → 应用。
 * 拒绝时返回原 state 引用；接受时返回新 state。纯函数，不 mutate 入参。
 */
export function applyInteraction(state, event) {
  const { type, targetId, tick } = event;
  if (!VALID_TYPES.includes(type)) {
    return { state, accepted: false, reason: 'INVALID_TYPE' };
  }
  if (type === 'gift' && !isValidGiftType(event.giftType)) {
    return { state, accepted: false, reason: 'INVALID_GIFT' };
  }
  if (isCooldownActive(state, targetId, tick, COOLDOWN_TICKS)) {
    return { state, accepted: false, reason: 'COOLDOWN' };
  }
  const target = state.characters[targetId];
  const nextTarget = {
    ...target,
    affinity: addAffinity(target.affinity, affinityDelta(type)),
    mood: nextMood(target.mood, type),
    lastInteractionTick: tick,
  };
  return {
    state: { ...state, characters: { ...state.characters, [targetId]: nextTarget } },
    accepted: true,
    reason: null,
  };
}
