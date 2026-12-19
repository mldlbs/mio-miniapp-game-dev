'use strict';

import { createInitialState } from './state.js';
import { applyInteraction } from './interaction.js';
import { serialize } from './save.js';

// 零依赖演示入口：跑 E1 -> E2 -> E3，只打印 JSON，不做断言，始终可运行（退出码 0）。
const E1 = { type: 'greeting', actorId: 'bibi', targetId: 'bobo', tick: 1 };
const E2 = { type: 'gift', actorId: 'bibi', targetId: 'bobo', tick: 3, giftType: 'dew_drop' };
const E3 = { type: 'consolation', actorId: 'bobo', targetId: 'bibi', tick: 5 };

let state = createInitialState(['bibi', 'bobo']);
state = applyInteraction(state, E1).state;
state = applyInteraction(state, E2).state;
state = applyInteraction(state, E3).state;

const demo = {
  scene: state.scene,
  tick: state.tick,
  bibi: { affinity: state.characters.bibi.affinity, mood: state.characters.bibi.mood },
  bobo: { affinity: state.characters.bobo.affinity, mood: state.characters.bobo.mood },
  payload: serialize(state),
};

console.log(JSON.stringify(demo));
