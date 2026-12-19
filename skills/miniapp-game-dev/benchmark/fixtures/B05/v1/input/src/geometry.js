'use strict';

/**
 * 列表尺寸是否有效：至少 1 个元素（健康模块，回归守护对象）。
 * @param {number} size
 */
export function isValidSize(size) {
  return size >= 1;
}
