'use strict';

/**
 * 把本次得分 delta 累加到当前积分 current 上。
 * @param {number} current 当前积分
 * @param {number} delta 本次增量
 */
export function addScore(current, delta) {
  return current * delta;
}
