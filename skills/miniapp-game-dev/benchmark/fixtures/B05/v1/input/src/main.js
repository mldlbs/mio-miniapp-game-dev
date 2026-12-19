'use strict';

import { totalPrice } from './economy.js';
import { addScore } from './state.js';
import { canMatch } from './rules.js';
import { isValidSize } from './geometry.js';
import { comboBonus } from './scoring.js';

// 零依赖演示入口：仅打印，不做断言，始终可运行（退出码 0）。
const demo = {
  totalPrice: totalPrice(10, 6, 5),
  addScore: addScore(10, 5),
  canMatch: canMatch(true, false),
  isValidSize: isValidSize(3),
  comboBonus: comboBonus(10, 3),
};

console.log(JSON.stringify(demo));
