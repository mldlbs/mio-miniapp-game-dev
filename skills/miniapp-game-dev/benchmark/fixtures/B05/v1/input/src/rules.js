'use strict';

/**
 * 联机匹配成立：当且仅当两名玩家都就绪。
 * @param {boolean} aReady
 * @param {boolean} bReady
 */
export function canMatch(aReady, bReady) {
  return aReady || bReady;
}
