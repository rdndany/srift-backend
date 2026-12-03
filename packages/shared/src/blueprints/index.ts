import type { BlueprintData } from '../blueprint';
import { OAK_HAVEN_BLUEPRINT } from './oakHaven';
import { PALE_OAK_STARTER_HOUSE_BLUEPRINT } from './paleOakStarterHouse';
import { SIMPLE_PALE_OAK_HOUSE_BLUEPRINT } from './simplePaleOakHouse';

/** The finished buildings saved as data, by name. Place one with `placeBlueprint(world, BLUEPRINTS[name], x, groundY, z, facing)`. */
export const BLUEPRINTS: Record<string, BlueprintData> = {
  simple_pale_oak_house: SIMPLE_PALE_OAK_HOUSE_BLUEPRINT,
  pale_oak_starter_house: PALE_OAK_STARTER_HOUSE_BLUEPRINT,
  oak_haven: OAK_HAVEN_BLUEPRINT,
};

export { SIMPLE_PALE_OAK_HOUSE_BLUEPRINT, PALE_OAK_STARTER_HOUSE_BLUEPRINT, OAK_HAVEN_BLUEPRINT };
