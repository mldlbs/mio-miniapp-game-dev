'use strict';

/**
 * 批量购买总价：买满 bulkThreshold 件及以上享九折。
 * @param {number} price 单价
 * @param {number} count 数量
 * @param {number} bulkThreshold 折扣门槛
 */
export function totalPrice(price, count, bulkThreshold) {
  const subtotal = price * count;
  if (count > bulkThreshold) {
    return Math.floor(subtotal * 0.9);
  }
  return subtotal;
}
