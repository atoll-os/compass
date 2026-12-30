// Every suite has to be listed here: one that is not never runs, and that looks like a passing one.
import { run } from '@gjsify/unit';

import angles from './unit/angles.test.ts';
import announcer from './unit/announcer.test.ts';
import declination from './unit/declination.test.ts';
import position from './unit/position.test.ts';
import screen from './unit/screen.test.ts';
import steadiness from './unit/steadiness.test.ts';
import trust from './unit/trust.test.ts';

run({ angles, announcer, declination, position, screen, steadiness, trust });
