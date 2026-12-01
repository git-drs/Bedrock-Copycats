import fs from "fs";
import path from "path";

function mkDoorCube() {
  return {
    origin: [-8, 0, -8],
    size: [16, 16, 3],
    uv: {
      north: { uv: [0, 0], uv_size: [16, 16], material_instance: "north" },
      south: { uv: [0, 0], uv_size: [16, 16], material_instance: "south" },
      east: { uv: [0, 0], uv_size: [3, 16], material_instance: "east" },
      west: { uv: [13, 0], uv_size: [3, 16], material_instance: "west" },
      up: { uv: [16, 3], uv_size: [-16, -3], material_instance: "up" },
      down: { uv: [16, 3], uv_size: [-16, -3], material_instance: "down" }
    }
  };
}

function mkDoorItemHalf(oy) {
  return {
    origin: [-4, oy, -1.5],
    size: [8, 8, 3],
    uv: {
      north: { uv: [0, 0], uv_size: [16, 16], material_instance: "north" },
      south: { uv: [0, 0], uv_size: [16, 16], material_instance: "south" },
      east: { uv: [0, 0], uv_size: [3, 16], material_instance: "east" },
      west: { uv: [13, 0], uv_size: [3, 16], material_instance: "west" },
      up: { uv: [16, 3], uv_size: [-16, -3], material_instance: "up" },
      down: { uv: [16, 3], uv_size: [-16, -3], material_instance: "down" }
    }
  };
}

const fileData = {
  format_version: "1.21.20",
  "minecraft:geometry": [
    {
      description: {
        identifier: "geometry.copycat_door_lower",
        texture_width: 16,
        texture_height: 16,
        visible_bounds_width: 3,
        visible_bounds_height: 2.5,
        visible_bounds_offset: [0, 0.75, 0]
      },
      bones: [
        {
          name: "bb_main",
          pivot: [0, 0, 0],
          cubes: [mkDoorCube()]
        }
      ]
    },
    {
      description: {
        identifier: "geometry.copycat_door_upper",
        texture_width: 16,
        texture_height: 16,
        visible_bounds_width: 3,
        visible_bounds_height: 2.5,
        visible_bounds_offset: [0, 0.75, 0]
      },
      bones: [
        {
          name: "bb_main",
          pivot: [0, 0, 0],
          cubes: [mkDoorCube()]
        }
      ]
    },
    {
      description: {
        identifier: "geometry.copycat_door_item",
        texture_width: 16,
        texture_height: 16,
        visible_bounds_width: 2,
        visible_bounds_height: 2.5,
        visible_bounds_offset: [0, 0.75, 0]
      },
      bones: [
        {
          name: "bb_main",
          pivot: [0, 0, 0],
          cubes: [mkDoorItemHalf(0), mkDoorItemHalf(8)]
        }
      ]
    }
  ]
};

const targetPath = path.resolve("Bedrock Copycats [RP]/models/blocks/copycat_door.geo.json");
fs.writeFileSync(targetPath, JSON.stringify(fileData, null, "\t"));
console.log("Wrote " + targetPath);
