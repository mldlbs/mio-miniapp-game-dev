'use strict';

/** 情绪枚举（契约常量）。 */
export const MOODS = ['neutral', 'joyful', 'soothed', 'restrained'];

/**
 * 情绪状态转移：由 eventType 主导，currentMood 仅影响 greeting 的 restrained 分支。
 * @param {string} currentMood 当前情绪
 * @param {string} eventType 事件类型
 */
export function nextMood(currentMood, eventType) {
  if (eventType === 'greeting') {
    return currentMood === 'restrained' ? 'neutral' : 'joyful';
  }
  if (eventType === 'gift') {
    return 'joyful';
  }
  if (eventType === 'consolation') {
    return 'joyful';
  }
  return currentMood;
}
