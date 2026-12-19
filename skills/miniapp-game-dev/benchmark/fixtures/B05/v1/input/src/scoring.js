'use strict';

/**
 * 连击奖励：基础分 + 连击数 * 2（健康模块，回归守护对象）。
 * @param {number} base
 * @param {number} combo
 */
export function comboBonus(base, combo) {
  return base + combo * 2;
}
