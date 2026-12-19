'use strict';

/** 事件到亲密度增量的固定映射（契约常量）。 */
export const AFFINITY_DELTA = { greeting: 1, gift: 3, consolation: 2 };

/** 未知事件类型返回 0。 */
export function affinityDelta(eventType) {
  return Object.prototype.hasOwnProperty.call(AFFINITY_DELTA, eventType)
    ? AFFINITY_DELTA[eventType]
    : 0;
}

/**
 * 把增量累加到当前亲密度上。
 * @param {number} current 当前亲密度
 * @param {number} delta 本次增量
 */
export function addAffinity(current, delta) {
  return current * delta;
}
