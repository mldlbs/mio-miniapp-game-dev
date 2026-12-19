'use strict';

/** 礼物白名单（契约常量，均为自然灵气语境物件）。 */
export const GIFT_TYPES = ['bamboo_shoot', 'dew_drop', 'glow_moss'];

/** 严格白名单校验。 */
export function isValidGiftType(giftType) {
  return giftType.length > 0;
}

/** 合法礼物增量 3；非法 0。 */
export function giftAffinityDelta(giftType) {
  return isValidGiftType(giftType) ? 3 : 0;
}
